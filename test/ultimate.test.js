import test from 'node:test'
import assert from 'node:assert/strict'
import {player} from '../match.js'
import { buildStats } from '../stats.js'
import { calculate } from '../scaling.js'
import {profileFor} from '../fight-profile.js'
import combat from '../data/combat.json' with {type:'json'}
import heroStats from '../data/hero-stats.json' with {type:'json'}
import itemStats from '../data/item-stats.json' with {type:'json'}
import modifiers from '../data/modifiers.json' with {type:'json'}
import scaling from '../data/scaling.json' with {type:'json'}
import timings from '../data/timings.json' with {type:'json'}
import { preview, compareSkills, cooldownSource } from '../stats-view.js'

const db = {heroStats, itemStats, modifiers, scaling, timings, combat}
const cooldowns = p => calculate(db,p).filter(row => row.kind === 'cooldown')

test('reviewed cooldown conflicts retain the patch value and use the combat estimate before haste', () => {
  const found = new Set()
  for (const [hero, spells] of Object.entries(combat)) {
    const p = player(hero)
    p.items[0] = 'tyranny'
    for (const [slot, spell] of Object.entries(spells)) {
      const patch = timings.heroes[hero][slot]?.cooldown
      if (!patch) continue
      for (const [index, seconds] of spell.cooldown.entries()) {
        p.ranks[slot] = index+1
        const row = cooldowns(p).find(r=>r.slot===slot)
        const listed = patch.values[index] ?? patch.values.at(-1)
        assert.equal(row.start,seconds,`${hero} ${slot} rank ${index+1}`)
        if (listed === seconds) {
          assert.equal(row.conflict,undefined)
          continue
        }
        found.add(`${hero} ${slot}`)
        assert.deepEqual(row.conflict,{listed,version:patch.version})
        assert.match(cooldownSource(row),/predecessor_1\.19\.1_complete\.json/)
      }
    }
  }
  assert.deepEqual([...found].sort(),['adele ultimate','narbash secondary','sevarog primary'])
})

test('previews and fights agree for zero, ordinary, ultimate-only and combined haste', () => {
  const p = player('murdock')
  p.level = 12
  p.ranks.ultimate = 2
  for (const [items, normal, ultimate] of [
    [[], 0, 0],
    [['orion'], 20, 20],
    [['necrosis'], 0, 25],
    [['tyranny'], 10, 30],
    [['orion', 'tyranny'], 30, 50],
  ]) {
    const profile = profileFor(db,{...p,items})
    const rows = cooldowns(profile.p)
    const timer = rows.find(row=>row.slot === 'ultimate')
    assert.equal(timer.start,120)
    assert.equal(timer.value,12000/(100+ultimate))
    for (const row of rows) {
      assert.equal(row.haste,row.slot === 'ultimate' ? ultimate : normal)
    }
    assert.ok(profile.spells.some(s=>s.slot==='ultimate'))
    assert.ok(profile.spells.some(s=>s.slot!=='ultimate'))
    for (const spell of profile.spells) {
      assert.equal(spell.cooldown,rows.find(r=>r.slot===spell.slot).value)
    }
    if (items.length===1) {
      const delta = compareSkills(db,p,0,items[0]).find(row=>row.slot==='ultimate' && row.kind==='cooldown')
      assert.equal(delta.from,120)
      assert.equal(delta.to,timer.value)
    }
  }
})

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
