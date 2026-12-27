import assert from 'node:assert/strict'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { supportMove } from '../hero-support.js'
import { fightSettings } from '../match.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

const gadget = (options = {}) => fighter(0, 0, 'gadget', options)
const target = (index = 5, x = 875, y = 0) => ({ ...fighter(index, x, 'murdock'), y })
const miss = () => 0.999

test('Gadget slows, attaches, roots and catches the target in Tesla Dome during a real fight', () => {
  const a = gadget()
  const b = target()
  const profiles = [a]
  profiles[5] = b
  a.stats.movementSpeed = b.stats.movementSpeed = 0
  b.spells = []
  b.stats.health = 12000
  const side = { aim: 100, blink: 'off' }
  const settings = { ...fightSettings({ sides: [side, side] }), seconds: 4 }
  const fight = skirmish(profiles, settings, 1, { seats: [0, 5], plans: {} })
  assert.equal(fight.ours.casts, 4)
  const [source, victim] = fight.fighters
  assert.deepEqual(
    source.interactions.filter((event) => !event.includes('FDA')),
    [
      'Seek and Destroy slowed an enemy',
      'Sticky Mine attached to an enemy',
      'Security Gate rooted an enemy',
      'Tesla Dome hit a rooted enemy',
      'Tesla Dome stacked armor shred',
      'Basic empowered Sticky Mine',
    ],
  )
  close(victim.interrupted, 1.35)
  close(victim.disabled, 0)
  assert.ok(fight.theirs.shots > 0)
})

test('Gate waits for travel, roots enemies once across its width, and uses 40% magical power', () => {
  const a = gadget({ items: ['megacosm'] })
  close(spell(a, 'secondary').rows[0].value, 150 + 0.4 * a.stats.magicalPower)
  const b = target()
  const left = target(6, 1750, -200)
  left.stats.tenacity = 100
  const right = target(7, 875, 201)
  const beyond = target(8, 1751)
  fire(a, b, 'secondary', 0, [a], [b, left, right, beyond])
  advance(a, 0, 0.75)
  close(b.hp, b.max)
  assert.equal(b.rootUntil, undefined)
  advance(a, 0.75, 0.875)
  close(b.rootUntil, 0.875 + 1.35)
  close(b.ccUntil, 0)
  assert.ok(b.hp < b.max)
  advance(a, 0.875, 1.375)
  close(left.hp, left.max)
  advance(a, 1.375, 1.5)
  close(left.rootUntil, 1.5 + 1.35 / 2)
  advance(a, 1.5, 2.75)
  close(b.rootUntil, 0.875 + 1.35)
  close(right.hp, right.max)
  close(beyond.hp, beyond.max)
  close(a.fda, 5)
})

test('Allies can cross the same gate again to refresh their decaying speed, enemies cannot retrigger it', () => {
  const a = gadget()
  const ally = fighter(1, 875, 'gideon')
  const b = target()
  const late = target(6, 1751)
  fire(a, b, 'secondary', 0, [a, ally], [b, late])
  advance(a, 0, 0.875)
  close(supportMove(ally, 0.875), 1.5)
  close(supportMove(ally, 2.125), 1.25)
  const health = b.hp
  advance(a, 0.875, 1.5)
  b.x = ally.x = 1800
  advance(a, 1.5, 1.625)
  close(supportMove(ally, 1.625), 1.5)
  close(b.hp, health)
  late.x = 1700
  advance(a, 1.625, 1.75)
  close(late.rootUntil, 1.75 + 1.35)
  advance(a, 1.75, 2.75)
  ally.x = 1700
  advance(a, 2.75, 4.125)
  close(supportMove(ally, 4.125), 1)
})

test('A sidestep or a spell block avoids Gate entirely and control immunity blocks only the root', () => {
  const a = gadget()
  const b = target()
  const block = fighter(6, 825, 'grim-exe')
  const immune = target(7, 850)
  immune.immuneUntil = 2
  fire(a, b, 'secondary', 0, [a], [b, block, immune])
  fire(block, a, 'alternative', 0)
  b.y = 205
  advance(a, 0, 1.5)
  for (const x of [b, block, immune]) assert.equal(x.rootUntil, undefined)
  close(b.hp, b.max)
  close(block.hp, block.max)
  assert.equal(block.energyShield, null)
  assert.ok(immune.hp < immune.max)
})

test('The closest enemy on the mine path intercepts it, even when a different target had the droid', () => {
  const a = gadget({ augment: 'blast-zone' })
  const b = target()
  const c = target(6, 325, 75)
  fire(a, b, 'alternative', 0)
  assert.equal(a.gadgetFocus.target, b)
  fire(a, b, 'primary', 0, [a], [b, c])
  advance(a, 0, 0.125)
  assert.equal(a.mine, undefined)
  advance(a, 0.125, 0.25)
  assert.equal(a.mine.target, c)
  assert.equal(a.gadgetFocus.target, c)
  close(a.gadgetFocus.until, 2.7)
  basic(a, b, 0.5, miss, [b, c])
  assert.equal(a.mine.boosted, false)
  basic(a, c, 1, miss, [b, c])
  assert.equal(a.mine.boosted, true)
  close(a.fda, 3)
  advance(a, 0.25, 2.75)
  assert.equal(a.mine, null)
  assert.ok(a.interactions.has('Basic empowered Sticky Mine'))
})

test('A mine can attach to an ally near the landing spot after a dodge and follow the ally into a fight', () => {
  const a = gadget({ augment: 'blast-zone' })
  const b = target()
  const ally = fighter(1, 875, 'gideon')
  fire(a, b, 'primary', 0, [a, ally], [b])
  b.y = 600
  advance(a, 0, 0.25)
  assert.equal(a.gadgetFocus, undefined)
  ally.y = b.y
  advance(a, 0.25, 2.75)
  close(b.max - b.hp, 290)
  close(a.fda, 5)
  assert.ok(a.interactions.has('Ally attachment empowered Sticky Mine'))
})

test('A failed setup spends mana without focus, a slow, or a root', () => {
  const a = gadget()
  const b = target()
  for (const slot of ['alternative', 'primary', 'secondary', 'ultimate']) fire(a, b, slot, 0, [a], [b], miss)
  advance(a, 0, 5)
  close(b.hp, b.max)
  assert.ok(a.mana < a.stats.mana)
  assert.equal(a.gadgetFocus, undefined)
  assert.equal(b.slowUntil, undefined)
  assert.equal(b.rootUntil, undefined)
})

test('Tesla Dome expands over two seconds, keeps the stronger slow and stops hitting targets who leave', () => {
  const a = gadget()
  const b = target()
  const edge = target(6, b.x + 800)
  const outside = target(7, b.x + 801)
  fire(a, b, 'ultimate', 0, [a], [b, edge, outside])
  fire(a, b, 'alternative', 0)
  advance(a, 0, 1.875)
  close(edge.hp, edge.max)
  close(b.slow, 0.5)
  advance(a, 1.875, 2)
  close(edge.tesla, 1)
  close(edge.teslaUntil, 5)
  edge.y = 300
  advance(a, 2, 5)
  close(edge.tesla, 1)
  close(outside.hp, outside.max)
  close(b.tesla, 10)
  close(b.teslaUntil, 8)
})
