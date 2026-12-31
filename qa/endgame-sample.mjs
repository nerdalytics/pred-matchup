// Freeze both the input data and the field so Node and ScriptC see the
// same builds, matchup order and seeds, even across a source checkout.
import { readFileSync } from 'node:fs'
import { endgameRange, prepareEndgame } from '../endgame.js'
import { catalogInputs } from '../scripts/tournament-reuse.mjs'
import { roundRange } from '../tournament-ranges.js'
import { db } from './fight-fixture.js'

const file = process.argv[2]
const prior = file ? JSON.parse(readFileSync(file, 'utf8')) : null
const { groups, generation } = prepareEndgame(db, prior?.balance ?? 'benchmark', prior)
const data = catalogInputs.map((name) =>
  JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8')),
)
const { start, end } = endgameRange(groups.length, generation)
const tasks = []
// Spread 16 ordinary worker slices across the entire range of new pairs.
for (let i = 0; i < 16; i++) {
  const offset = start + Math.floor(((end - start) * (i + 0.5)) / 16)
  tasks.push(...roundRange(groups.length, offset, offset + 16))
}
console.log(JSON.stringify({ data, groups, tasks }))
