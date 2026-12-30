// Look back one main commit. Never run old code, check out an old tree,
// or take scores from another roster or an unaudited rules revision.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { db } from '../qa/fight-fixture.js'
import { maxBytes } from '../tournament-results.js'
import { balanceKey } from '../tournament-store.js'
import { published, releaseTags, requireAsset } from './tournament-releases.mjs'
import { createCache, priorCatalog } from './tournament-reuse.mjs'
import { ruleModules, rulesVersion } from './tournament-version.mjs'

const root = resolve(import.meta.dirname, '..')
const name = 'shared-rounds.json'

export function previousCatalog(exec = execFileSync) {
  const inputs = [
    '.node-version',
    'scripts/fight-worker.mjs',
    'tournament-evaluator.js',
    'tournament-ranges.js',
    ...ruleModules(root).keys(),
  ]
  exec('git', ['diff', '--quiet', 'HEAD^1', 'HEAD', '--', ...inputs], { cwd: root })
  return priorCatalog('data', (path) =>
    exec('git', ['show', `HEAD^1:${path}`], { cwd: root, maxBuffer: maxBytes }),
  )
}

export async function prepareReuse(output, prove = false, exec = execFileSync, build = createCache) {
  const dir = mkdtempSync(join(tmpdir(), 'verified-parent-'))
  try {
    const source = prove ? db : previousCatalog(exec)
    const balance = await balanceKey(source, rulesVersion(root))
    const { tag, fallback } = releaseTags(balance).rounds
    for (const key of [tag, fallback]) {
      if (!key) continue
      const assets = published(key, exec)
      if (!assets) continue
      requireAsset(assets, name)
      const digest = assets.find((asset) => asset.name === name).digest
      if (typeof digest !== 'string' || !/^sha256:[0-9a-f]{64}$/.test(digest))
        throw new Error('Missing published score digest.')
      const input = join(dir, name)
      exec('gh', ['release', 'download', key, '--pattern', name, '--output', input])
      return await build(input, digest.slice(7), output, source)
    }
    throw new Error('No compatible score source.')
  } catch (error) {
    // PR identity checks must prove that every single score is reused.
    // On main a cache miss always has the ordinary fresh-scoring path.
    if (prove) throw error
    console.warn(`Scoring all matchups from scratch. ${error.message}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const [output, mode] = process.argv.slice(2)
  if (!output || !['generate', 'compare'].includes(mode)) throw new Error('Use OUTPUT.json generate|compare.')
  const sha = await prepareReuse(output, mode === 'compare')
  if (sha) console.log(`digest=${sha}`)
}
