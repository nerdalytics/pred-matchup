// Snapshot the best build per hero while the publishing catalogue still
// matches the validated checkpoints. Never replay a fight for this view.
import { hash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { seedCount } from '../endgame-candidates.js'
import { readEvolutionResults } from '../evolution.js'
import { sources } from '../loadout.js'
import { checkEndgame, endgameIndex, standingsLimit } from '../published-endgame.js'
import { db as roster } from '../qa/fight-fixture.js'
import { buildLabel } from '../ranking-labels.js'
import { appendRounds, restoreRounds } from '../tournament-checkpoint.js'
import { blockLimit, extensionDepths, sharedBlocks, sharedRounds } from '../tournament-depths.js'
import { fightsPerPair } from '../tournament-engine.js'
import { checkHistory, historyLimit } from '../tournament-history.js'
import { createRun } from '../tournament-run.js'
import { balanceKey } from '../tournament-store.js'
import { rulesVersion } from './tournament-version.mjs'

function leaders(db, rows) {
  const best = new Map()
  for (const { player: p, name, points } of rows.toSorted((a, b) => b.points - a.points)) {
    if (best.has(p.hero)) continue
    const draft = [db.items.get(p.crest), ...sources(db, p)].filter(Boolean)
    best.set(p.hero, {
      hero: db.heroes.get(p.hero).name,
      build: `${p.role} · ${buildLabel(name)}`,
      score: points,
      items: p.items.map((id) => db.items.get(id).name).join(' → '),
      draft: draft.map((choice) => choice.name).join(' · '),
    })
  }
  return [...best.values()]
}

export async function stageHistory(
  site,
  db = roster,
  rules = rulesVersion(resolve(import.meta.dirname, '..')),
) {
  const data = join(site, 'data')
  const balance = await balanceKey(db, rules)
  const rounds = JSON.parse(readFileSync(join(data, 'tournament-results.json')))
  const rankings = JSON.parse(readFileSync(join(data, 'rankings.json')))
  if (
    (rounds.version !== 3 && !endgameIndex(rounds)) ||
    rankings.version !== 1 ||
    rounds.balance !== balance ||
    rankings.balance !== balance
  )
    throw new Error('Historical standings need matching published tournaments.')

  function verified(digest, ...parts) {
    if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Invalid tournament digest.')
    const bytes = readFileSync(join(data, ...parts))
    if (hash('sha256', bytes) !== digest) throw new Error('Tournament file changed.')
    return bytes
  }
  function block(digest, depth = sharedRounds) {
    const bytes = verified(digest, 'rounds', `${digest}.bin`)
    const limit = rounds.version === 4 ? standingsLimit : blockLimit(depth)
    return JSON.parse(gunzipSync(bytes, { maxOutputLength: 2 * limit }))
  }
  const history = { version: 1, balance, seconds: rounds.seconds }
  if (rounds.version === 4) {
    const { generation, groups, rows } = checkEndgame(rounds, block(rounds.files.all))
    // The first row per hero scored against all twenty builds of every rival.
    const games = (groups.length - 1) * seedCount * fightsPerPair
    history.generation = generation
    if (rounds.recoverySeconds) history.recoverySeconds = rounds.recoverySeconds
    history.all = leaders(
      db,
      groups.map(([champion], h) => ({
        ...champion,
        points: (100 * (rows[h][0] + rows[h][1] / 2)) / games,
      })),
    )
  } else {
    for (const mode of ['all', 'fit', 'profiles']) {
      let parent = rounds.files[mode]
      let saved = restoreRounds(db, block(parent), balance, mode)
      if (mode === 'all') {
        for (const [i, digest] of sharedBlocks(rounds).entries()) {
          saved = appendRounds(db, saved, block(digest, extensionDepths[i]), parent, 'preview')
          parent = digest
        }
        history.rounds = Number(saved.state.depth)
      }
      const engine = createRun(db, saved.ready)
      history[mode] = leaders(
        db,
        engine.standings(saved.state).map((row) => ({ ...row, ...engine.entrant(row.index) })),
      )
    }
  }
  const path = 'rankings/overall.json'
  if (!/^[a-f0-9]{64}$/.test(rankings.revision)) throw new Error('Invalid ranking revision.')
  const overall = JSON.parse(verified(rankings.files[path], 'tournaments', rankings.revision, path))
  const { complete, settings, rows } = readEvolutionResults(db, overall, balance)
  if (!complete || settings.goal !== 'overall' || settings.seconds !== history.seconds)
    throw new Error('Missing overall ranking.')
  history.generations = settings.generations
  history.overall = leaders(
    db,
    rows.map((row) => ({ ...row, points: 100 * row.score })),
  )
  const text = `${JSON.stringify(checkHistory(history, balance))}\n`
  if (Buffer.byteLength(text) > historyLimit) throw new Error('Historical standings too large.')
  writeFileSync(join(data, 'tournament-history.json'), text)
  return history
}

if (import.meta.main) await stageHistory(process.argv[2])
