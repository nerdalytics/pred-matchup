// Exercise the two compiled artifacts against the independent JS engine.
// Never assert that a particular hero ought to win.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fightSettings, player } from '../match-rules.js'
import { certifiedBalance, odinDuels, summarySize } from '../odin-duels.js'
import { wasmHost } from '../odin-wasm.js'
import { fightPool } from '../scripts/fight-pool.mjs'
import { nativeHost } from '../scripts/odin-native.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { balanceKey } from '../tournament-balance.js'
import { fightEvaluator } from '../tournament-evaluator.js'
import { buildPool } from '../tournament-pool.js'
import { db } from './fight-fixture.js'
import { referenceDuel } from './odin-reference.mjs'

const bytes = readFileSync('reports/odin/duels.wasm')
const module = await WebAssembly.compile(bytes)
assert.deepEqual(WebAssembly.Module.imports(module), [])
assert.ok(bytes.length < 512 * 1024, 'Check for accidentally linked runtime or debug data.')
const balance = await balanceKey(db, rulesVersion(resolve('.')))
const native = nativeHost()
const wasm = wasmHost(module, 2)
assert.ok(wasm)
assert.deepEqual(wasm.layout, native.layout)
if (balance !== certifiedBalance && !process.argv.includes('--recertify')) {
  console.log('Unverified rules use JavaScript. Run with --recertify to check the new balance.')
  process.exit(0)
}

const groups = [...buildPool(db, 'fit')]
let pairs = 0
function check(config, tasks) {
  const reference = fightEvaluator(db)
  reference({ type: 'configure', generation: 1, config })
  // Two slots force repeated eviction, including between swapped seats.
  const hosts = [native, wasm]
  const last = []
  const scorers = hosts.map((host, i) =>
    odinDuels(
      db,
      config,
      {
        ...host,
        run(...args) {
          last[i] = host.run(...args)?.subarray(0, 240)
          return last[i]
        },
      },
      2,
    ),
  )
  let active
  const compare = referenceDuel(db, config, (details, a, b) => {
    for (const [k, value] of details.entries()) {
      for (const [index, output] of last.entries()) {
        if (!Object.is(value, output[k])) {
          assert.fail(
            JSON.stringify({
              engine: index ? 'wasm' : 'native',
              heroes: [a, b].map((p) => [p.hero, p.augment]),
              task: active.join('/'),
              duel: Math.floor(k / summarySize),
              field: k % summarySize,
              expected: value,
              got: output[k],
            }),
          )
        }
      }
    }
  })
  for (const task of tasks) {
    active = task
    const [expected] = reference({ type: 'score', generation: 1, tasks: [task] })
    for (const scorer of scorers) assert.deepEqual(scorer(...task), expected, task.join('/'))
    assert.ok(last[0] && last[1])
    assert.deepEqual(compare(...task), expected)
    pairs++
  }
}

const size = groups.length
const local = (seconds) => fightSettings({ seconds, minute: 30, peak: true })
// Exercise all hero kits and all augments, including the ones that did not
// survive the initial search. Cover normal trials and fresh leader checks.
const count = Math.max(...Object.values(db.augments).map((list) => list.length))
for (let round = 0; round < count; round++) {
  const roster = groups.map(([entry]) => {
    const list = db.augments[entry.player.hero]
    return [{ ...entry, player: { ...entry.player, augment: list[round % list.length].id } }]
  })
  const tasks = roster.map((_, i) => [i, (i + round * 11 + 1) % size, round ? round * size + i : 0])
  check({ mode: 'endgame', groups: roster, fight: local(20) }, tasks)
}
for (const seconds of [5, 20, 60]) {
  const tasks = Array.from({ length: 6 }, (_, i) => [i * 7, (i * 7 + seconds) % size])
  check({ mode: 'fit', groups, fight: local(seconds) }, tasks)
}
// Profile mode flattens groups. Cumulative duels interleave entrants
// by rank and use BigInt indices. Exercise more than the opening builds.
const profiles = [...buildPool(db, 'profiles', ['phase', 'wukong', 'crunch', 'kallari'])]
const offsets = profiles.map((_, i) => profiles.slice(0, i + 1).flat().length - 1)
check({ mode: 'profiles', groups: profiles, fight: local(20) }, [
  [offsets[1], offsets[3]],
  [offsets[0], offsets[2]],
])
check({ mode: 'all', groups: profiles, fight: local(20) }, [
  [5n, 2n],
  [8n, 7n],
])
// Small input-only reproductions. G17 exposed early death before Natural
// Infusion. G74 exercises Falcon Crunch, Ghost in the Machine, Kindred
// Surge with changing max health and Polarity Strike's self shield.
const regressions = JSON.parse(readFileSync(new URL('./odin-cases.json', import.meta.url)))
const saved = regressions.map((entry) => [{ player: { ...player(entry.hero), level: 18, ...entry } }])
check({ mode: 'endgame', groups: saved, fight: local(20) }, [
  [0, 1],
  [2, 3],
  [2, 4],
  [5, 6],
  [7, 8],
  // G0. Voidgazer exposure expires independently of Arterial Grip.
  [9, 10],
  [11, 10],
])

// Exercise the actual Node-API worker environment, including per-pair
// metrics and a second configuration with fresh leader trials.
process.env.ENDGAME_ODIN = resolve('reports/odin/duels.node')
const pool = fightPool(db, 2, true)
try {
  const config = { mode: 'endgame', groups }
  const reference = fightEvaluator(db)
  for (const generation of [1, 2]) {
    await pool.configure(config)
    reference({ type: 'configure', generation, config })
    const tasks = Array.from({ length: 6 }, (_, i) => [i + 1, i, generation - 1])
    const actual = await pool.score(tasks)
    const expected = reference({ type: 'score', generation, tasks })
    for (const [index, { cpuMicros, ...result }] of actual.entries()) {
      assert.ok(Number.isFinite(cpuMicros))
      assert.deepEqual(result, expected[index])
    }
    assert.equal(actual.length, expected.length)
  }
} finally {
  await pool.close()
}
console.log(
  `Matched ${pairs * 6} fights across ${size} heroes in JS, native Odin and Wasm, including all 40 fields.`,
)
