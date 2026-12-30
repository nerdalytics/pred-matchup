import assert from 'node:assert/strict'
import test from 'node:test'
import { skirmish } from '../fight.js'
import { fightSettings } from '../match.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

const adele = (augment = '') => fighter(0, 0, 'adele', { augment })
function enemy(index, x, y = 0, items = []) {
  const b = fighter(index, x, 'murdock', { items })
  b.stats.physicalArmor = 0
  b.y = y
  return b
}

test('Adele opens with Imperial Lash instead of spending Auto Blink within its 1,300 reach', () => {
  const duel = [adele(), enemy(5, 0)]
  const settings = fightSettings({ sides: [{ aim: 100 }, { blink: 'off' }] })
  // Seed 8 opens at 1,159 units with Adele ready to cast.
  const result = skirmish(duel, { ...settings, seconds: 0.125 }, 8, undefined, { track: 0 })
  assert.deepEqual(result.gear.casts, { alternative: 1 })
  close(result.ours.blinks, 0)
  close(result.ours.damage, 100)
})

test('Imperial Lash pierces the entire line, roots each hit and moves only Adele to its farthest hit', () => {
  const a = adele()
  const b = enemy(5, 300, 400)
  const c = enemy(6, 780, 1040)
  const d = enemy(7, -60, -80)
  const e = enemy(8, 460, 280)
  const f = enemy(9, 783, 1044)
  c.stats.tenacity = 100
  fire(a, b, 'alternative', 0, [a], [c, d, b, e, f])
  close(a.x, 780)
  close(a.y, 1040)
  close(b.x, 300)
  close(b.y, 400)
  close(b.rootUntil, 0.75)
  close(c.rootUntil, 0.375)
  for (const x of [b, c]) close(x.max - x.hp, 100)
  for (const x of [d, e, f]) {
    assert.ok(!x.rootUntil)
    close(x.hp, x.max)
  }
})

test('a spell shield removes only that Lash contact while CC immunity still permits Adele’s dash', () => {
  const a = adele()
  const b = enemy(5, 300)
  const c = enemy(6, 750)
  const d = enemy(7, 1000, 0, ['mesmer'])
  c.immuneUntil = 2
  fire(a, b, 'alternative', 0, [a], [d, c, b])
  close(a.x, 750)
  close(b.rootUntil, 0.75)
  close(c.max - c.hp, 100)
  assert.ok(!c.rootUntil)
  close(d.hp, d.max)
  assert.ok(!d.rootUntil)
  close(d.veilReady, 60)
})

test('a missed or blocked Lash cannot move Adele, refund cooldown or plant Seeds', () => {
  for (const kind of ['miss', 'ward', 'stasis', 'hidden', 'out of range']) {
    const a = adele('seeds-of-dominion')
    const b = enemy(5, kind === 'out of range' ? 1301 : 350, 0, kind === 'ward' ? ['mesmer'] : [])
    if (kind === 'stasis') b.buff.stasis = true
    if (kind === 'hidden') b.hidden = 1
    fire(a, b, 'alternative', 0, [a], [b], () => Number(kind === 'miss'))
    close(a.x, 0)
    close(a.cd.alternative, spell(a, 'alternative').cooldown)
    close(b.hp, b.max)
    assert.ok(!b.rootUntil && !b.slowUntil && !a.timeline?.length)
  }
})

test('root and grounding prevent Adele moving to her Lash target', () => {
  for (const root of [true, false]) {
    const a = adele()
    if (root) a.rootUntil = 1
    else a.debuff.ground = true
    fire(a, enemy(5, 400), 'alternative', 0)
    close(a.x, 0)
  }
})

test('Seeds refunds once and plants a four-second thornbush at the dash endpoint', () => {
  const a = adele('seeds-of-dominion')
  const b = enemy(5, 200)
  const c = enemy(6, 900)
  const d = enemy(7, 900, 200)
  fire(a, b, 'alternative', 0, [a], [b, c, d])
  close(a.x, 900)
  close(a.cd.alternative, spell(a, 'alternative').cooldown * 0.9)
  assert.ok(!b.slowUntil)
  close(c.slow, 0.1)
  close(d.slow, 0.1)
  close(d.hp, d.max)
  a.x = 0
  d.x += 34
  advance(a, 0, 0.125)
  close(d.hp, d.max)
  d.x += 36
  advance(a, 0.125, 4)
  close(d.max - d.hp, 4)
  d.x += 35
  advance(a, 4, 5)
  close(d.max - d.hp, 4)
  close(d.slowUntil, 5)
})

test('Queen’s Garden interrupts channels and grounds enemies in place while Lash only roots', () => {
  for (const slot of ['ultimate', 'alternative']) {
    const a = adele()
    const b = fighter(5, 400, 'mourn')
    fire(b, a, 'secondary', 0)
    b.hoverUntil = 2
    fire(a, b, slot, 0.125)
    close(b.rootUntil, 0.875)
    close(b.x, 400)
    close(b.hoverUntil, slot === 'ultimate' ? 0.125 : 2)
    close(b.channelUntil, slot === 'ultimate' ? 0.125 : 1.5)
    advance(b, 0.125, 1.5)
    close(a.max - a.hp, slot === 'ultimate' ? 0 : 200)
  }
})

test('the initial Garden slam respects immunity and spell shields, later entrants only meet the bushes', () => {
  const a = adele()
  const b = enemy(5, 100, 0, ['mesmer'])
  const c = enemy(6, 200)
  const d = enemy(7, 550)
  const e = enemy(8, 551)
  c.immuneUntil = 2
  for (const x of [b, c, d, e]) x.airborne = 2
  fire(a, b, 'ultimate', 0, [a], [b, c, d, e])
  close(b.hp, b.max)
  close(c.max - c.hp, 125)
  close(d.airborne, 0)
  close(d.rootUntil, 0.75)
  close(d.x, 550)
  for (const x of [b, c, e]) {
    close(x.airborne, 2)
    assert.ok(!x.rootUntil && !x.slowUntil)
  }
  e.x = 500
  advance(a, 0, 0.125)
  close(e.hp, e.max)
  close(e.airborne, 2)
  close(e.slow, 0.45)
  assert.ok(!e.rootUntil)
})

test('grounding stops an in-flight Ascend and immediately ends Howitzer’s barrage', () => {
  const a = adele()
  const b = fighter(5, 450, 'serath')
  const c = fighter(6, 500, 'howitzer')
  fire(b, a, 'secondary', 0)
  fire(c, a, 'ultimate', 0)
  assert.ok(b.airborne > 0.125 && c.hoverUntil > 0.125)
  fire(a, b, 'ultimate', 0.125, [a], [b, c])
  advance(b, 0.125, 1.5)
  advance(c, 0.125, 1.5)
  close(a.hp, a.max)
  close(b.x, 450)
  close(c.x, 500)
  close(b.airborne, 0.125)
  close(c.hoverUntil, 0.125)
})
