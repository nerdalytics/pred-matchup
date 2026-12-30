import { readFileSync, statSync } from 'node:fs'
import { db } from '../qa/fight-fixture.js'
import { maxBytes } from '../tournament-results.js'
import { readStandings } from '../tournament-standings.js'
import { balanceKey } from '../tournament-store.js'

const path = process.argv[2]
if (!path) throw new Error('Usage: node scripts/check-standings.mjs FILE.json')
if (statSync(path).size > maxBytes) throw new Error('Standings exceed the 64 MiB import limit.')
const file = JSON.parse(readFileSync(path, 'utf8'))
const { engine, state } = readStandings(db, file, await balanceKey(db))
if (engine.through(state.depth) !== state.done)
  throw new Error('This save includes a partial round. Finish the round before archiving it.')
console.log(`${state.depth} full rounds · ${state.rows.length} builds · ${state.done} pairings`)
console.log('Standings checked. Individual duel scores are unavailable.')
