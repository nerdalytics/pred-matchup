// Standalone compiler target. Keep the GitHub coordinator and its process,
// artifact and worker APIs out of this single-threaded compatibility check.
import { readFileSync } from 'node:fs'
import { endgameDuels } from '../endgame.js'
import { catalog } from '../match-rules.js'

const { data, groups, tasks } = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const db = catalog(...data)
const duel = endgameDuels(db, groups)
for (const [i, j] of tasks) console.log(JSON.stringify(duel(i, j)))
