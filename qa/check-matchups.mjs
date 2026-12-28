// Run from the repository root with node qa/check-matchups.mjs.
// This checks the engine's behavior on repeated inputs.
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { planBuild } from '../build-plan.js'
import { profileFor } from '../fight-profile.js'
import { skirmish } from '../fight.js'
import { fightSettings, newMatch, player } from '../match.js'
import { db } from './fight-fixture.js'

const heroes = [...db.heroes.values()]
const builds = heroes.map(({ id, roles }) => {
  const match = newMatch()
  match.players[0] = player(id)
  match.role = roles[0]
  return { ...planBuild(db, match, 0).player, level: 18 }
})

function finite(value) {
  if (typeof value === 'number') return Number.isFinite(value)
  if (value && typeof value === 'object') return Object.values(value).every(finite)
  return true
}

function check(mode, players, options) {
  const settings = fightSettings(options)
  // Reuse each profile for every opponent. Keep mirror opponents independent.
  const left = players.map((p) => profileFor(db, p))
  const right = players.map((p) => profileFor(db, p))
  const before = JSON.stringify([left, right])
  let pairs = 0
  for (const [i, a] of left.entries()) {
    for (const [j, b] of right.entries()) {
      const seed = 10000 + players.length * i + j
      const label = `${mode} · ${a.p.hero} vs ${b.p.hero} · seed ${seed}`
      try {
        const first = skirmish([a, b], settings, seed)
        const replay = skirmish([a, b], settings, seed)
        assert.ok(finite(first) && [0, 0.5, 1].includes(first.score), 'Invalid numeric output')
        for (const side of [first.ours, first.theirs]) {
          assert.ok(side.damage >= 0 && side.healing >= 0, 'Negative damage or healing')
          assert.ok(side.health >= 0 && side.health <= 1 + 1e-8, 'Health fraction outside 0–1')
          assert.ok(side.alive === 0 || side.alive === 1, 'Invalid survivor count')
        }
        assert.ok(isDeepStrictEqual(first, replay), 'Different results on replay')
        pairs++
      } catch (cause) {
        throw new Error(label, { cause })
      }
    }
  }
  assert.ok(JSON.stringify([left, right]) === before, `${mode} changed a starting profile`)
  console.log(`${mode} · ${pairs} ordered pairs and ${pairs} matching replays · starting profiles unchanged`)
  return pairs
}

const early = heroes.map(({ id }) => ({ ...player(id), level: 1 }))
const tower = builds.map((p, i) => ({ ...p, augment: db.augments[p.hero][i % db.augments[p.hero].length].id }))
let total = check('Level 1', early, { seconds: 10 })
total += check('Level 18', builds, { seconds: 20, minute: 30 })
total += check('Enemy tower', tower, {
  seconds: 15,
  minute: 25,
  terrain: 'enemy-tower',
  sides: [
    { aim: 100, blink: 'engage' },
    { aim: 100, blink: 'escape' },
  ],
})
console.log(`${heroes.length} heroes · ${total} cases · ${2 * total} simulations including replays`)
