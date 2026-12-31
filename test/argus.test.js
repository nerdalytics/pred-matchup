import assert from 'node:assert/strict'
import test from 'node:test'
import { argusReady } from '../argus.js'
import { applyControl } from '../cc.js'
import { crest } from '../combat-effects.js'
import { skirmish } from '../fight.js'
import { cancelCasts } from '../hero-timing.js'
import { fightSettings } from '../match.js'
import { canDisplace } from '../position.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

const argus = (options = {}) => fighter(0, 0, 'argus', options)
function target(index = 5, x = 450) {
  const b = fighter(index, x, 'murdock')
  b.max = b.hp = b.stats.health = 12000
  b.spells = []
  return b
}

test('Dread Nova and Ether Crystal build Disintegration on each hero independently', () => {
  const a = argus()
  const b = target()
  const c = target(6, 550)
  const d = target(7, 800)
  fire(a, b, 'primary', 0, [a], [b, c, d])
  close(b.ccUntil, 1.45)
  close(c.ccUntil, 1.45)
  close(d.ccUntil, 0)
  fire(a, b, 'secondary', 0.75, [a], [b, c, d])
  advance(a, 0.75, 2.75)
  const nova = spell(a, 'primary').rows[0].value
  const storm = spell(a, 'secondary').rows[0].value
  for (const enemy of [b, c]) close(enemy.max - enemy.hp, nova + 4 * storm + 4 + 6 + 8 + 10)
  close(d.max - d.hp, 4 * storm + 4 + 6 + 8)
  close(c.x, b.x)
})

test('rank five keeps firing and escalating beyond both 3.5 seconds and twelve stacks', () => {
  const a = argus()
  const b = target()
  const start = a.mana
  fire(a, b, 'alternative', 0)
  advance(a, 0, 5)
  close(start - a.mana, 20 * 17)
  // Twenty shots. Nineteen bonuses begin at 4 and increase by 2 per hit.
  close(a.damage, 20 * 37 + (19 * (4 + 40)) / 2)
  assert.ok(a.channelUntil > 5)
})

test('lower ranks stop after 3.5 seconds and only then start their cooldown', () => {
  const a = argus({ ranks: { alternative: 4 } })
  const b = target()
  fire(a, b, 'alternative', 0)
  advance(a, 0, 3.5)
  close(a.channelUntil, 3.5)
  close(a.cd.alternative, 7)
  const spent = a.stats.mana - a.mana
  close(spent, 14 * 16)
  const before = a.damage
  fire(a, b, 'alternative', 3.5)
  advance(a, 3.5, 7)
  close(a.damage, before)
  fire(a, b, 'alternative', 7)
  advance(a, 7, 7.25)
  close(a.damage - before, 31)
})

test('each intercepted projectile still costs mana and the two-second mark expires on schedule', () => {
  const a = argus()
  const b = target()
  const steel = fighter(6, 250, 'steel')
  fire(a, b, 'alternative', 0, [a], [b, steel])
  advance(a, 0, 0.25)
  close(a.damage, 37)
  steel.forceWall = { x: 200, y: 0, dir: { x: 1, y: 0 }, until: 2.25, halfWidth: 100 }
  advance(a, 0.25, 2)
  close(a.damage, 37)
  advance(a, 2, 2.25)
  close(a.damage, 74)
  close(a.stats.mana - a.mana, 9 * 17)
  advance(a, 2.25, 2.5)
  close(a.damage, 74 + 37 + 4)
})

test('mana gates the first and later projectiles, with Mana Catalyst sustaining further hits', () => {
  const a = argus()
  const b = target()
  a.mana = 16
  fire(a, b, 'alternative', 0)
  assert.equal(a.casts, 0)
  for (const augment of ['', 'mana-catalyst']) {
    const c = argus({ augment })
    c.mana = 47
    fire(c, b, 'alternative', 0)
    advance(c, 0, 1)
    if (augment) {
      close(c.damage, 37 * 3 + 4 + 6)
      close(c.mana, 47 - 3 * 17 + c.damage * 0.12)
    } else {
      close(c.damage, 37 * 2 + 4)
      close(c.mana, 13)
    }
    assert.ok(c.interactions.has('Particle Shredder ran out of mana'))
  }
})

test('stun or silence between shots breaks Shredder, while a root allows it to continue', () => {
  for (const kind of ['stun', 'silence', 'root']) {
    const a = argus()
    const b = target()
    fire(a, b, 'alternative', 0)
    advance(a, 0, 0.25)
    applyControl(b, a, { control: { kind, duration: [0.5] }, rank: 1 }, 0.25)
    advance(a, 0.25, 1)
    if (kind === 'root') {
      close(a.stats.mana - a.mana, 4 * 17)
      close(a.damage, 4 * 37 + 4 + 6 + 8)
    } else {
      close(a.stats.mana - a.mana, 17)
      close(a.damage, 37)
      close(a.cd.alternative, 0.25 + 3.5)
      assert.ok(a.interactions.has('Particle Shredder interrupted'))
    }
  }
})

test('Shredder reaches 1550 and Obliterator can finish a wounded or retreating hero', () => {
  const a = argus()
  const b = target(5, 1550)
  const sh = spell(a, 'alternative')
  const ult = spell(a, 'ultimate')
  assert.ok(argusReady(a, sh, b, 0, 1550))
  assert.ok(!argusReady(a, sh, b, 0, 1551))
  assert.ok(!argusReady(a, ult, b, 0, 1550))
  assert.ok(argusReady(a, ult, b, 0, 1551))
  assert.ok(!argusReady(a, ult, b, 0, 5001))
  assert.ok(argusReady(argus({ augment: 'infinite-obliteration' }), ult, b, 0, 5001))
  fire(a, b, 'alternative', 0)
  advance(a, 0, 0.25)
  close(a.damage, 37)
  b.x = 1551
  advance(a, 0.25, 0.5)
  close(a.damage, 37)
  b.hp = 500
  assert.ok(argusReady(argus(), ult, b, 0, 1500))
})

test('a fight casts Nova, Crystal then Shredder against a healthy target', () => {
  const a = argus()
  const b = target()
  a.stats.movementSpeed = b.stats.movementSpeed = 0
  const profiles = [a]
  profiles[5] = b
  const side = { aim: 100, blink: 'off' }
  const settings = fightSettings({ sides: [side, side] })
  const duel = (seconds) => skirmish(profiles, { ...settings, seconds }, 1, { seats: [0, 5], plans: {} })
  assert.ok(duel(0.75).theirs.disabled > 0)
  assert.equal(duel(1.5).ours.casts, 2)
  const full = duel(6)
  assert.equal(full.ours.casts, 3)
  assert.ok(full.fighters[0].interactions.includes('Particle Shredder'))
  assert.ok(full.fighters[0].interactions.includes('Disintegration stacked'))
})

test('Steel can block individual projectiles without cancelling Shredder or applying free stacks', () => {
  const a = argus()
  const b = target()
  const steel = fighter(6, 250, 'steel')
  fire(a, b, 'alternative', 0, [a], [b, steel])
  advance(a, 0, 0.25)
  close(a.damage, 37)
  steel.forceWall = { x: 200, y: 0, dir: { x: 1, y: 0 }, until: 0.75, halfWidth: 100 }
  advance(a, 0.25, 0.5)
  close(a.damage, 37)
  assert.ok(steel.interactions.has('Force Shield · projectile blocked'))
  advance(a, 0.5, 0.75)
  close(a.damage, 37 + 37 + 4)
  close(a.stats.mana - a.mana, 3 * 17)
})

test('an absorbed projectile adds no stack, and a stopped ultimate fires no later beams', () => {
  const a = argus()
  const b = target()
  b.shields.push({ amount: 37, until: 2 })
  fire(a, b, 'alternative', 0)
  advance(a, 0, 0.5)
  close(a.damage, 37)
  const c = argus()
  fire(c, b, 'ultimate', 0)
  advance(c, 0, 0.75)
  assert.ok(c.damage > 0)
  const before = c.damage
  c.silenceUntil = 1.5
  advance(c, 0.75, 4)
  close(c.damage, before)
  assert.ok(c.channelUntil < 1)
})

test('death ends a long channel and a revival cannot skip its cooldown', () => {
  const a = argus()
  const b = target()
  fire(a, b, 'alternative', 0)
  advance(a, 0, 4)
  cancelCasts(a, 4)
  close(a.cd.alternative, 7.5)
  const damage = a.damage
  fire(a, b, 'alternative', 6.5)
  advance(a, 6.5, 7.5)
  close(a.damage, damage)
})

test('A target leaving Obliterator range ends the volley unless Infinite Obliteration is active', () => {
  for (const augment of ['', 'infinite-obliteration']) {
    const a = argus({ augment })
    const b = target()
    fire(a, b, 'ultimate', 0)
    b.x = 5001
    advance(a, 0, 0.75)
    if (augment) {
      assert.ok(a.damage > 0)
      close(b.slowUntil, 2.25)
    } else {
      close(a.damage, 0)
      close(a.channelUntil, 0.75)
    }
  }
})

test('Obliterator blocks Consume and Roar movement only until its channel ends', () => {
  for (const augment of ['', 'roar-of-torment']) {
    const a = argus()
    const b = fighter(5, 400, 'akeron', { augment })
    fire(a, b, 'ultimate', 0)
    fire(b, a, 'ultimate', 0)
    advance(b, 0, 0.25)
    close(a.x, 0)
    close(b.damage, augment ? 93.75 : 25)
    a.silenceUntil = 1
    advance(a, 0.25, 0.375)
    assert.ok(a.obliteratorUntil > 0.5 && a.channelUntil < 0.5)
    advance(b, 0.25, 0.5)
    close(a.x, augment ? -90 : 90)
  }
})

test('Pushes and pulls leave channeling Argus in place while damage, stuns and slows still land', () => {
  for (const [hero, slot, delay = 0, augment = ''] of [
    ['gideon', 'ultimate', 0.25],
    ['mourn', 'alternative', 1],
    ['riktor', 'alternative', 0.125],
    ['crunch', 'alternative', 0.25],
    ['legion', 'secondary'],
    ['sevarog', 'ultimate'],
    ['yin', 'alternative'],
    ['yurei', 'ultimate', 1.5],
    ['narbash', 'alternative', 0.125],
    ['howitzer', 'secondary', 0.25],
    ['ikra', 'primary', 0.125, 'undertow'],
    ['steel', 'primary', 0.375],
  ]) {
    function receive(channeling) {
      const a = argus()
      const b = fighter(5, 300, hero, { augment })
      if (channeling) fire(a, b, 'ultimate', 0)
      if (hero === 'crunch') Object.assign(b, { turbo: 2, turboUntil: 10 })
      fire(b, a, slot, 0)
      advance(b, 0, delay)
      return a
    }
    const normal = receive(false)
    const casting = receive(true)
    assert.notEqual(normal.x, 0, hero)
    assert.equal(casting.x, 0, hero)
    assert.ok(casting.hp < casting.max, hero)
    assert.equal(casting.hp, normal.hp, hero)
    assert.equal(casting.ccUntil, normal.ccUntil, hero)
    assert.equal(casting.slowUntil, normal.slowUntil, hero)
  }
})

test('Fly Trap still stuns through Obliterator and crests apply only their remaining effects', () => {
  const a = argus()
  const b = fighter(5, 300, 'the-fey')
  fire(a, b, 'ultimate', 0)
  fire(b, a, 'ultimate', 0)
  a.x = 100
  advance(a, 0, 1)
  close(a.x, 100)
  assert.ok(a.ccUntil > 1 && a.hp < a.max)
  for (const id of ['exodus', 'rift-walkers']) {
    const actor = fighter(5, id === 'exodus' ? 300 : 900, 'steel', { crest: id })
    const victim = argus()
    fire(victim, actor, 'ultimate', 0)
    crest(actor, victim, 0, [actor])
    close(victim.x, 0)
    if (id === 'exodus') assert.ok(victim.ccUntil > 0 && victim.hp < victim.max)
    else close(actor.x, 500)
  }
})

test('Push protection expires with the channel, ordinary immunity or a depleted Reprisal shield', () => {
  const a = argus()
  fire(a, target(), 'ultimate', 0)
  assert.equal(canDisplace(a, a.channelUntil - 0.125), false)
  assert.equal(canDisplace(a, a.channelUntil), true)
  const b = target()
  b.immuneUntil = 1
  assert.equal(canDisplace(b, 0), false)
  assert.equal(canDisplace(b, 1), true)
  b.reprisal = { until: 3, amount: 10 }
  assert.equal(canDisplace(b, 2), false)
  b.reprisal.amount = 0
  assert.equal(canDisplace(b, 2), true)
})
