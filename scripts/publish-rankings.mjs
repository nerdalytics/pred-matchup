// The release stores a whole CLI export. Each Pages deployment can rebuild
// independently importable rankings from it without running any fights.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { goalLabels, readEvolutionResults } from '../evolution.js'
import { db as roster } from '../qa/fight-fixture.js'
import { sharedRounds, sharedSeconds } from '../tournament-checkpoint.js'
import { maxBytes } from '../tournament-results.js'
import { balanceKey } from '../tournament-store.js'
import { rulesVersion } from './tournament-version.mjs'

const root = resolve(import.meta.dirname, '..')
export const settings = { hero: 'all', role: 'auto', goal: 'all', opponent: '', generations: 3, seconds: 20 }
const digest = (data) => createHash('sha256').update(data).digest('hex')

export async function releaseKey(db = roster, rules = rulesVersion(root)) {
  return `tournament-v1-${digest(JSON.stringify([await balanceKey(db, rules), settings, sharedRounds, sharedSeconds]))}`
}

function split(db, file, balance) {
  if (!file?.complete || !isDeepStrictEqual(file.settings, settings))
    throw new Error('Expected a complete tournament with the publication settings.')
  const { rows } = readEvolutionResults(db, file, balance)
  // The importer recomputes scores and sanitizes player data. Do not copy
  // tampered scores, extra fields or reconstructed Counter panels into files.
  const clean = rows.map(({ counters, ...row }) => row)
  if (!isDeepStrictEqual(clean, file.rows) || file.discoveries.length)
    throw new Error('Tournament rows differ from the validated results.')

  const parts = new Map()
  function part(path, goal, opponent = '') {
    const matches = (r) => r.goal === goal && (!opponent || r.opponents[0][0] === opponent)
    const shard = {
      version: 2,
      mode: 'evolution',
      balance,
      settings: { ...settings, goal, opponent },
      complete: true,
      rows: clean.filter(matches),
      // A Counter query needs the opponent's finalists in all other goals
      // to reconstruct exactly the same winning builds as the original run.
      discoveries: opponent ? clean.filter((r) => r.goal !== 'opponent' && r.player.hero === opponent) : [],
    }
    const report = readEvolutionResults(db, shard, balance)
    if (!isDeepStrictEqual(report.rows, rows.filter(matches)))
      throw new Error('Ranking differs from the original tournament.')
    parts.set(path, `${JSON.stringify(shard)}\n`)
  }
  for (const goal of Object.keys(goalLabels)) {
    if (goal !== 'opponent') part(`rankings/${goal}.json`, goal)
  }
  for (const hero of db.heroes.keys()) {
    if (!/^[a-z0-9-]+$/.test(hero)) throw new Error('Invalid hero ID.')
    part(`counter/${hero}.json`, 'opponent', hero)
  }
  return parts
}

export async function stageRankings(input, site, db = roster, rules = rulesVersion(root)) {
  if (statSync(input).size > maxBytes) throw new Error('Tournament export exceeds the size limit.')
  const balance = await balanceKey(db, rules)
  const parts = split(db, JSON.parse(readFileSync(input, 'utf8')), balance)
  const files = Object.fromEntries([...parts].map(([path, text]) => [path, digest(text)]))
  const manifest = { version: 1, balance, settings, files }
  manifest.revision = digest(JSON.stringify(manifest))
  const data = join(site, 'data')
  const dir = join(data, 'tournaments', manifest.revision)
  for (const folder of ['rankings', 'counter']) mkdirSync(join(dir, folder), { recursive: true })
  for (const [path, text] of parts) writeFileSync(join(dir, path), text)
  execFileSync('python3', [join(import.meta.dirname, 'ranking-archive.py'), ...parts.keys()], { cwd: dir })
  writeFileSync(join(data, 'rankings.json'), `${JSON.stringify(manifest)}\n`)
  return manifest
}

if (import.meta.main) {
  const [command, input, site] = process.argv.slice(2)
  if (command === 'key') console.log(await releaseKey())
  else if (command === 'stage' && input && site) {
    const { files, revision } = await stageRankings(input, site)
    console.log(`Staged ${Object.keys(files).length} rankings and ZIP for ${revision}`)
  } else throw new Error('Use key or stage INPUT.json SITE_ROOT.')
}
