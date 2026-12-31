// Lookup and retention use the same release identities. The two exports
// can change independently even though the original tag bundled both.
import { execFileSync } from 'node:child_process'
import { hash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { db } from '../qa/fight-fixture.js'
import { extensionDepths, sharedRounds, sharedSeconds } from '../tournament-checkpoint.js'
import { releaseLimits } from '../tournament-depths.js'
import { maxBytes } from '../tournament-results.js'
import { balanceKey } from '../tournament-store.js'
import { previous, stacking } from '../tournament-update.js'
import { originalDigests } from './original-rounds.mjs'
import { settings } from './publish-rankings.mjs'
import { rulesVersion } from './tournament-version.mjs'

const original = { hero: 'all', role: 'auto', goal: 'all', opponent: '', generations: 3, seconds: 20 }
const files = { rankings: 'tournament-results.json', rounds: 'shared-rounds.json' }
// Only the coordinator reads full shared extensions. Keep the existing
// ranking import bound and use the snapshot archive budget for Pages.
function assetLimit(name) {
  if (name === files.rounds) return releaseLimits.maxBytes
  if (name === 'endgame.json') return 16 * 1024 * 1024
  if (name === 'tournament-pages.json.gz') return 96 * 1024 * 1024
  return maxBytes
}
const digest = (inputs) => hash('sha256', JSON.stringify(inputs))

export function releaseTags(balance, search = settings, rounds = sharedRounds, seconds = sharedSeconds) {
  // Keep the historical v1 inputs fixed. Moving to 50 rounds must still
  // find the rankings in a combined 40-round release and vice versa.
  const legacy = `tournament-v1-${digest([balance, original, 40, 20])}`
  return {
    rankings: {
      tag: `tournament-rankings-v1-${digest([balance, search])}`,
      fallback: isDeepStrictEqual(search, original) ? legacy : undefined,
    },
    rounds: {
      tag: `tournament-rounds-v1-${digest([balance, rounds, seconds])}`,
      fallback: rounds === 40 && seconds === 20 ? legacy : undefined,
    },
  }
}

export function extensionTag(parent, through) {
  if (!/^[0-9a-f]{64}$/.test(parent) || !extensionDepths.includes(through))
    throw new Error('Invalid tournament extension key.')
  return `tournament-extension-v1-${through}-${parent}`
}

// Use the original chain only when all three releases are available.
// The ranking generator and PR byte comparisons still need exact matches.
function originalChain(exec) {
  const base = releaseTags(previous).rounds.fallback
  let parent
  for (const [depth, key] of Object.entries(originalDigests)) {
    const tag = parent ? extensionTag(parent, Number(depth)) : base
    const assets = published(tag, exec)
    if (!assets) return
    requireAsset(assets, files.rounds)
    if (assets.find(({ name }) => name === files.rounds).digest !== `sha256:${key}`) return
    parent = key
  }
  return base
}

export function published(tag, exec = execFileSync) {
  let response
  try {
    response = exec('gh', ['api', '--include', `repos/{owner}/{repo}/releases/tags/${tag}`], {
      encoding: 'utf8',
      stdio: 'pipe',
    })
  } catch (error) {
    // Match the actual HTTP status line, never text in a diagnostic or body.
    if (error.status === 1 && /^HTTP\/\d+(?:\.\d+)? 404\b/.test(error.stdout)) return null
    throw error
  }
  const headers = /^HTTP\/\d+(?:\.\d+)? 200\b[\s\S]*?\r?\n\r?\n/.exec(response)
  if (!headers) throw new Error(`Invalid release response for ${tag}.`)
  const release = JSON.parse(response.slice(headers[0].length))
  if (release.tag_name !== tag || release.draft !== false || !Array.isArray(release.assets))
    throw new Error(`Invalid release for ${tag}.`)
  return release.assets
}

export function requireAsset(assets, name) {
  const matches = assets.filter((asset) => asset.name === name)
  const [asset] = matches
  if (
    matches.length !== 1 ||
    asset.state !== 'uploaded' ||
    !Number.isSafeInteger(asset.size) ||
    asset.size < 1 ||
    asset.size > assetLimit(name)
  )
    throw new Error(`Missing or invalid tournament asset: ${name}.`)
}

export function lookup(tags, pullRequest, exec = execFileSync, rankingsOnly = false) {
  const changes = pullRequest
    ? new Set(
        exec('git', ['diff', '--name-only', '--no-renames', '-z', 'HEAD^1', 'HEAD', '--'], {
          encoding: 'utf8',
        }).split('\0'),
      )
    : null
  const reuseFiles = ['scripts/tournament-reuse.mjs', 'scripts/previous-tournament.mjs']
  const freshFiles = ['scripts/shared-rounds.mjs', 'tournament-ranges.js']
  const triggers = {
    rankings: ['scripts/partition-tournament.mjs'],
    rounds: [...freshFiles, ...reuseFiles],
  }
  const releases = new Map()
  const output = {}
  for (const [part, name] of Object.entries(files)) {
    if (rankingsOnly && part !== 'rankings') continue
    const { tag, fallback } = tags[part]
    output[`${part}_tag`] = tag
    output[`${part}_mode`] = pullRequest ? 'skip' : 'generate'
    if (changes && !triggers[part].some((file) => changes.has(file))) continue
    for (const candidate of [tag, fallback]) {
      if (!candidate) continue
      if (!releases.has(candidate)) releases.set(candidate, published(candidate, exec))
      const assets = releases.get(candidate)
      if (!assets) continue
      requireAsset(assets, name)
      output[`${part}_tag`] = candidate
      output[`${part}_mode`] = pullRequest ? 'compare' : 'reuse'
      break
    }
  }
  if (output.rounds_mode === 'compare' && !freshFiles.some((file) => changes.has(file)))
    output.prove_reuse = 'true'
  if (output.rounds_mode === 'generate' && tags.rounds.tag === releaseTags(stacking).rounds.tag) {
    const base = originalChain(exec)
    if (base) {
      output.rounds_tag = base
      output.rounds_mode = 'reuse'
    }
  }
  return output
}

export function retain(tags, tag, file, sha, exec = execFileSync) {
  const part = Object.keys(files).find((key) => tags[key]?.tag === tag)
  if (!part || files[part] !== basename(file) || !/^[a-f0-9]{40}$/.test(sha))
    throw new Error('Expected the current split release tag, asset and commit.')
  const info = statSync(file)
  if (!info.isFile() || !info.size || info.size > assetLimit(files[part]))
    throw new Error('Invalid tournament export.')
  let assets = published(tag, exec)
  if (!assets) {
    try {
      exec('gh', [
        'release',
        'create',
        tag,
        resolve(file),
        '--target',
        sha,
        '--prerelease',
        '--latest=false',
        '--title',
        `Tournament ${part} ${tag.slice(-12)}`,
        '--notes',
        part === 'rounds'
          ? 'Use Load results in Build tournament for the verified rounds and compact browser history.'
          : 'Open the JSON in Builds → Build tournament → Open results file.',
      ])
      return
    } catch (error) {
      // A simultaneous publisher can win after our lookup. Accept only the
      // identical verified bytes, just as on a retry after publication.
      assets = published(tag, exec)
      if (!assets) throw error
    }
  }
  requireAsset(assets, files[part])
  const prior = exec('gh', ['release', 'download', tag, '--pattern', files[part], '--output', '-'], {
    maxBuffer: assetLimit(files[part]),
  })
  if (!readFileSync(file).equals(prior)) throw new Error(`Different results already published for ${tag}.`)
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2)
  const rules = rulesVersion(resolve(import.meta.dirname, '..'))
  const tags = releaseTags(await balanceKey(db, rules))
  if (command === 'keys' && !args.length) console.log(JSON.stringify(tags, null, 2))
  else if (['lookup', 'rankings'].includes(command) && !args.length) {
    const output = lookup(
      tags,
      process.env.GITHUB_EVENT_NAME === 'pull_request',
      execFileSync,
      command === 'rankings',
    )
    for (const [key, value] of Object.entries(output)) console.log(`${key}=${value}`)
  } else if (command === 'retain' && args.length === 2) {
    retain(tags, args[0], args[1], process.env.GITHUB_SHA)
  } else throw new Error('Use keys, lookup or retain TAG FILE.')
}
