// Only read catalogue JSON from first-parent history. Never run old code,
// check out an old tree or take scores across a rules or roster change.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { db } from '../qa/fight-fixture.js'
import { extensionDepths, sharedRounds } from '../tournament-depths.js'
import { maxBytes } from '../tournament-results.js'
import { balanceKey } from '../tournament-store.js'
import { extensionTag, published, releaseTags, requireAsset } from './tournament-releases.mjs'
import { catalogInputs, createCache, priorCatalog } from './tournament-reuse.mjs'
import { ruleModules, rulesVersion } from './tournament-version.mjs'

const root = resolve(import.meta.dirname, '..')
const name = 'shared-rounds.json'

export function previousCatalog(exec = execFileSync, revision = 'HEAD^1') {
  const inputs = [
    '.node-version',
    'scripts/fight-worker.mjs',
    'tournament-evaluator.js',
    'tournament-ranges.js',
    ...ruleModules(root).keys(),
  ]
  exec('git', ['diff', '--quiet', revision, 'HEAD', '--', ...inputs], { cwd: root })
  return priorCatalog('data', (path) =>
    exec('git', ['show', `${revision}:${path}`], { cwd: root, maxBuffer: maxBytes }),
  )
}

// Extensions can start several UI releases after a balance patch. Try the
// direct parent first, then the states before recent catalogue changes.
export function* revisions(exec) {
  yield 'HEAD^1'
  const paths = catalogInputs.map((file) => `data/${file}`)
  const commits = exec('git', ['rev-list', '--first-parent', '--max-count=8', 'HEAD^1', '--', ...paths], {
    cwd: root,
    encoding: 'utf8',
  })
  for (const sha of commits.trim().split('\n')) if (/^[a-f0-9]{40}$/.test(sha)) yield `${sha}^1`
}

function release(key, exec) {
  const assets = published(key, exec)
  if (!assets) return
  requireAsset(assets, name)
  const digest = assets.find((asset) => asset.name === name).digest
  if (typeof digest !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(digest))
    throw new Error('Missing published score digest.')
  return { key, digest: digest.slice(7) }
}

// Each extension tag depends on its predecessor's exact bytes. Follow the
// published digests, downloading only the target and its immediate parent.
function chain(balance, through, exec) {
  const { tag, fallback } = releaseTags(balance).rounds
  let target = release(tag, exec) ?? (fallback && release(fallback, exec))
  if (!target) return
  let parent
  for (const depth of extensionDepths) {
    if (depth > through) break
    parent = target
    target = release(extensionTag(parent.digest, depth), exec)
    if (!target) return
  }
  return { parent, target }
}

export async function prepareReuse(
  output,
  prove = false,
  exec = execFileSync,
  build = createCache,
  through = sharedRounds,
) {
  const dir = mkdtempSync(join(tmpdir(), 'verified-parent-'))
  try {
    if (through !== sharedRounds && !extensionDepths.includes(through))
      throw new Error('Invalid reuse depth.')
    function download({ key }, file) {
      const input = join(dir, file)
      exec('gh', ['release', 'download', key, '--pattern', name, '--output', input])
      return input
    }
    const rules = rulesVersion(root)
    const seen = new Set(prove ? [] : [await balanceKey(db, rules)])
    for (const revision of prove ? [null] : revisions(exec)) {
      const source = prove ? db : previousCatalog(exec, revision)
      if (!isDeepStrictEqual([...source.heroes.keys()], [...db.heroes.keys()]))
        throw new Error('Tournament roster changed.')
      const balance = await balanceKey(source, rules)
      if (seen.has(balance)) continue
      seen.add(balance)
      const files = chain(balance, through, exec)
      if (!files) continue
      const { parent, target } = files
      const extension = parent && { through, parent: parent.digest, prior: download(parent, 'prior.json') }
      return await build(download(target, name), target.digest, output, source, extension)
    }
    throw new Error('No compatible score source.')
  } catch (error) {
    // PR identity checks must prove that every single score is reused.
    // On main a cache miss always has the ordinary fresh-scoring path.
    if (prove) throw error
    console.warn(`Scoring new matchups without a previous balance cache. ${error.message}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const [output, mode, through = sharedRounds] = process.argv.slice(2)
  if (!output || !['generate', 'compare'].includes(mode))
    throw new Error('Use OUTPUT.json generate|compare [THROUGH].')
  const sha = await prepareReuse(output, mode === 'compare', execFileSync, createCache, Number(through))
  if (sha) console.log(`digest=${sha}`)
}
