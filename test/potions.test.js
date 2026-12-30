import assert from 'node:assert/strict'
import test from 'node:test'
import { upkeep } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { profileFor } from '../fight-profile.js'
import { scoreboardMatch } from '../lanes.js'
import { placeInLane } from '../lane-edit.js'
import { fightSettings, newMatch, player, restore } from '../match.js'
import { potionAmounts } from '../potions.js'
import { advance, close, db, fighter } from '../qa/fight-fixture.js'
import { decodeMatch, encodeMatch } from '../share.js'
import { render } from '../view.js'

const lane = (options = {}) => fighter(0, 0, 'murdock', { role: 'Offlane', ...options })

test('default lane supply restores health gradually across two separate 15s doses', () => {
  for (const role of ['Offlane', 'Midlane', 'Carry', 'Support']) {
    const a = lane({ role, level: 1 })
    a.hp -= 500
    a.mana = 0
    advance(a, 0, 5)
    close(a.healing, 40)
    advance(a, 5, 15)
    close(a.healing, 120)
    advance(a, 15, 20)
    close(a.healing, 160)
    advance(a, 20, 45)
    close(a.healing, 240)
    close(a.mana, 0)
    assert.ok(a.interactions.has('Refillable Potion'))
  }
})

test('single doses follow the estimated 6/11/16 breakpoints and cannot overheal', () => {
  for (const level of [1, 6, 11, 16]) {
    const a = lane({ level, potion: 'refillable-1' })
    a.hp -= 400
    advance(a, 0, 31)
    close(a.healing, 120 + (110 * (level - 1)) / 15)
    assert.deepEqual(potionAmounts(level, true), potionAmounts(level + 2, true))
  }
  const a = lane()
  a.hp -= 125
  advance(a, 0, 40)
  close(a.hp, a.max)
  close(a.healing, 125)
})

test('Divine restores both resources, can activate for mana alone and respects Blight', () => {
  for (const [level, health, mana] of [
    [1, 150, 70],
    [18, 260, 120],
  ]) {
    const a = lane({ level, potion: 'divine' })
    advance(a, 0, 2)
    assert.equal(a.interactions.size, 0)
    a.mana -= mana
    advance(a, 2, 7)
    close(a.mana, a.stats.mana - (mana * 2) / 3)
    close(a.healing, 0)
    advance(a, 7, 17)
    close(a.mana, a.stats.mana)
    a.hp -= 300
    a.blight = 40
    advance(a, 17, 40)
    close(a.healing, health * 0.55)
    close(a.mana, a.stats.mana)
    assert.ok(a.interactions.has('Divine Potion'))
  }
})

test('Divine restores health without creating a mana pool for Eden', () => {
  const m = newMatch()
  m.view = 'In game'
  m.players[0] = { ...player('eden'), level: 18, potion: 'divine-1' }
  const a = fighter(0, 0, 'eden', { ...m.players[0], role: m.role })
  a.hp -= 350
  a.mana = 0
  advance(a, 0, 15)
  close(a.healing, 260)
  close(a.mana, 0)
  assert.match(render(db, m), /Divine · 250g · 260 HP over 15s/)
})

test('silence, stasis and hard CC delay a new charge. An active dose continues through CC', () => {
  const a = lane({ potion: 'divine-1' })
  a.hp -= 600
  a.mana = 0
  a.silenceUntil = 2
  advance(a, 0, 1)
  a.ccUntil = 3
  advance(a, 1, 2)
  a.buff.stasis = true
  advance(a, 2, 4)
  assert.equal(a.interactions.size, 0)
  a.buff.stasis = false
  advance(a, 4, 5)
  a.ccUntil = 30
  advance(a, 5, 40)
  close(a.healing, 260)
  close(a.mana, 120)
})

test('Jungle, unresolved roles, unavailable charges and death prevent use', () => {
  for (const options of [{ role: 'Jungle', potion: 'divine' }, { role: '' }, { potion: 'none' }]) {
    const a = lane(options)
    a.hp -= 500
    a.mana = 0
    advance(a, 0, 30)
    close(a.healing, 0)
    close(a.mana, 0)
    assert.equal(a.interactions.size, 0)
  }
  const dead = lane({ potion: 'divine' })
  dead.hp = 0
  dead.mana = 0
  upkeep(dead, 1, 0.125)
  close(dead.hp, 0)
  close(dead.mana, 0)
  assert.equal(dead.interactions.size, 0)
})

test('shared settings follow the hero. A lane change to Jungle suspends Divine in the UI and in combat', async () => {
  const m = newMatch()
  m.view = 'In game'
  m.players[0] = { ...player('murdock'), hp: 50, potion: 'divine-1' }
  m.players[5] = { ...player('kira'), hp: 50, role: 'Carry', potion: 'none' }
  const copy = await decodeMatch(db, await encodeMatch(m))
  assert.deepEqual(copy, m)
  const group = { seats: [0, 5], plans: {} }
  function run() {
    const { players } = scoreboardMatch(db, copy)
    const profiles = players.map((p) => p.hero && profileFor(db, p))
    const { fighters } = skirmish(profiles, fightSettings({ seconds: 5 }), 123, group)
    assert.ok(!fighters[1].interactions.includes('Refillable Potion'))
    return fighters[0].interactions.includes('Divine Potion')
  }
  assert.match(render(db, copy), /data-potion[^>]*divine-1[^>]*250g/)
  assert.ok(run())
  placeInLane(copy, 0, 'Jungle', db)
  const jungle = render(db, copy)
  assert.match(jungle, /Hunt · no potion/)
  assert.doesNotMatch(jungle, /data-potion/)
  assert.ok(!run())
  placeInLane(copy, 0, 'Midlane', db)
  assert.ok(run())
  assert.equal(copy.players[0].potion, 'divine-1')
  assert.ok(copy.players[0].items.every((item) => !item))
})

test('old and invalid links restore the starter supply', () => {
  for (const potion of [undefined, 'unknown', '__proto__', ['divine'], 1]) {
    assert.equal(restore(db, { players: [{ potion }] }).players[0].potion, 'refillable')
  }
})
