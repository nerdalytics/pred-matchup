import test from 'node:test'
import assert from 'node:assert/strict'
import {player} from '../match.js'
import {buildStats, preview} from '../stats.js'
import {calculate, compareSkills} from '../scaling.js'
import heroStats from '../data/hero-stats.json' with {type:'json'}
import itemStats from '../data/item-stats.json' with {type:'json'}
import modifiers from '../data/modifiers.json' with {type:'json'}
import scaling from '../data/scaling.json' with {type:'json'}
import timings from '../data/timings.json' with {type:'json'}

const db = {heroStats, itemStats, modifiers, scaling, timings}
const cooldowns = p => calculate(db,p).filter(row => row.kind === 'cooldown')

test('permanent haste bonuses apply to the intended ability slots', () => {
  for (const [id, regular, ultimate] of [
    ['elysia', 0, 25], ['necrosis', 0, 25], ['spear-of-desolation', 10, 25],
    ['warp-stream', 10, 25], ['tyranny', 10, 20]
  ]) {
    const p = player('murdock')
    p.items[0] = id
    const rows = cooldowns(p)
    assert.equal(rows.length, 4)
    for (const row of rows) {
      const expected = row.slot === 'ultimate' ? regular + ultimate : regular
      assert.equal(row.haste, expected, `${id} ${row.slot}`)
      assert.equal(row.value, row.start * 100 / (100 + expected))
    }
  }
})

test('ultimate haste stacks with general haste and stays separate from Orion’s conversion', () => {
  const p = player('murdock')
  p.ranks.ultimate = 2
  p.items[0] = 'orion'
  p.items[1] = 'tyranny'
  const {base, total} = buildStats(db,p)
  assert.equal(total.abilityHaste, 30)
  assert.equal(total.ultimateHaste, 20)
  assert.equal(total.attackSpeed, base.attackSpeed + 24)
  assert.equal(cooldowns(p).find(r => r.slot === 'ultimate').value, 80)

  p.items[2] = 'necrosis'
  const changes = preview(db,p,2,'')
  assert.deepEqual(changes.find(r => r.key === 'ultimateHaste'), {key:'ultimateHaste', from:45, to:20})
  const times = compareSkills(db,p,2,'').filter(r => r.kind === 'cooldown')
  assert.equal(times.length, 1)
  assert.equal(times[0].slot, 'ultimate')
  assert.equal(times[0].from, 120 * 100 / 175)
  assert.equal(times[0].to, 80)
  assert.equal(p.items[2], 'necrosis')
})
