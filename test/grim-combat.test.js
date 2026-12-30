import { strict as assert } from 'node:assert'
import test from 'node:test'
import { gunRange, sentrySpeed } from '../attack-chains.js'
import { basic, attackInterval } from '../combat-effects.js'
import { critChance } from '../critical.js'
import { shoot } from '../fight.js'
import { advance, close, fighter, fire, spell } from '../qa/fight-fixture.js'

const grim = (opts) => fighter(0, 0, 'grim-exe', opts)
const target = (index = 5, items = []) => fighter(index, 500, 'riktor', { items })
const normal = () => 0.99

test('Pulsefire converts basics before the toggle is learned and through both modes', () => {
  for (const [level, mana, empowered] of [
    [1, 200, false],
    [18, 29, false],
    [18, 30, true],
  ]) {
    const a = grim({ level, items: ['plasma-blade'] })
    const b = target()
    b.stats.magicalArmor = 100
    b.stats.physicalArmor = 300
    a.mana = mana
    assert.equal(gunRange(a, 0), empowered ? 1650 : 1350)
    basic(a, b, 0, normal)
    const base = a.base.physicalPower + 0.675 * 35
    const bonus = 0.1 * a.stats.physicalPower + 0.08 * 45
    close(b.max - b.hp, (base + (empowered ? bonus : 0)) / 2)
    assert.equal(a.mana, level === 1 ? mana : empowered ? 0 : 37)
    assert.equal(a.plasma, 1)
    assert.equal(b.slowUntil, undefined)
    assert.equal(spell(a, 'secondary'), undefined)
  }
})

test('Sentry speeds up the next shot, carries into Assault and grants nothing for a miss', () => {
  const a = grim({ items: ['plasma-blade'] })
  const b = target()
  b.settings = { jumps: false }
  a.next = a.attempts = a.mana = 0
  shoot(a, b, 0, normal, 0, [b])
  close(a.next, attackInterval(a, 0))
  assert.equal(a.mana, 0)
  const time = a.next
  for (let i = 1; i <= 4; i++) {
    const t = a.next
    shoot(a, b, t, normal, 1, [b])
    close(a.next - t, 1.3 / ((a.stats.attackSpeed + i * 16) / 100))
    assert.equal(a.mana, 8 * i)
  }
  assert.equal(gunRange(a, a.next), 1650)
  assert.equal(sentrySpeed(a, a.next), 64)
  shoot(a, b, a.next, normal, 1, [b])
  assert.equal(a.mana, 2)
  assert.equal(sentrySpeed(a, time + 3), 48)
})

test('Plasma stacks once per landed basic, with one crit roll for Assault and its cleave', () => {
  const a = grim({ items: ['plasma-blade', 'imperator'] })
  const b = target()
  const c = target(6, ['wardens-faith'])
  const shot = a.basics[0].value + a.assault.value
  for (let i = 0; i < 6; i++) {
    close(critChance(a, i), 0.4 + 0.04 * Math.min(i, 5))
    const hp = b.hp
    const nearby = c.hp
    basic(a, b, i, () => 0.57, [b, c])
    const critical = i === 5
    close(hp - b.hp, shot * (critical ? 1.8 : 1) + (i === 1 ? a.passive.value : 0))
    close(nearby - c.hp, shot * (critical ? 1.8 * 0.8 : 1))
  }
  assert.equal(a.combatCritHits, 1)
  assert.equal(a.plasma, 5)
  assert.equal(a.pulsefire.has(c), false)
  close(critChance(a, 8), 0.4)
  basic(a, b, 8, normal)
  assert.equal(a.plasma, 1)
})

test('Plasma stacks feed later Tainted Rounds hits and Nuclear Rounds casts, then expire', () => {
  const a = grim({ items: ['plasma-blade', 'tainted-rounds', 'nuclear-rounds'] })
  const shot = a.basics[0].value + a.assault.value
  for (let i = 0; i < 2; i++) {
    const b = target()
    basic(a, b, i, normal)
    const blight = 0.1 * (a.stats.physicalPower - a.base.physicalPower) + 0.2 * (60 + 4 * i)
    close(b.max - b.hp, shot + blight * (1 + shot / b.max))
  }
  for (const [t, multiplier] of [
    [2, 1.168],
    [12, 1.16],
  ]) {
    const b = target()
    fire(a, b, 'primary', t)
    close(b.max - b.hp, spell(a, 'primary').rows[0].value * multiplier)
  }
})

test('Sky Splitter and Resolution stay physical on a magical crit and use pre-hit health', () => {
  const a = grim({ items: ['sky-splitter', 'resolution', 'plasma-blade'] })
  const b = target()
  b.stats.magicalArmor = 200
  b.stats.physicalArmor = 100 + a.stats.physicalPenetration
  basic(a, b, 0, () => 0)
  const shot = a.basics[0].value + a.assault.value
  close(b.max - b.hp, (1.5 * shot) / 3 + (0.035 * b.max + 0.025 * a.stats.mana) / 2)
})

test('Lightning Hawk applies its slow only on the charged hit', () => {
  const a = grim({ items: ['lightning-hawk', 'plasma-blade'] })
  const b = target()
  a.momentum = 90
  basic(a, b, 1, normal)
  assert.equal(b.slowUntil, undefined)
  basic(a, b, 2, normal)
  assert.equal(b.slow, 0.2)
  assert.equal(b.slowUntil, 2.75)
  basic(a, b, 2.5, normal)
  assert.equal(b.slowUntil, 2.75)
})

test('Reboot applies to the remaining timers and only Ashbringer gets gear credit', () => {
  const a = grim({ augment: 'reboot-exe', items: ['ashbringer', 'plasma-blade'] })
  const b = target()
  basic(a, b, 0, normal)
  a.cd = { primary: 9, alternative: 17, ultimate: 60 }
  basic(a, b, 1, () => 0)
  close(a.cd.primary, 1 + 8 * 0.75 * 0.88)
  close(a.cd.alternative, 1 + 16 * 0.75 * 0.88)
  close(a.itemRefunds.primary, 8 * 0.75 * 0.12)
  assert.equal(a.cd.ultimate, 60)
  assert.ok(a.interactions.has('Reboot.exe shortened basic cooldowns'))
})

test('System Restore keeps Energy Shield a self block even on a support', () => {
  const a = grim({ augment: 'system-restore', role: 'Support' })
  assert.equal(spell(a, 'alternative').sustain, false)
})

test('Instant Reload checks health after GTFO, then consumes the recast', () => {
  const c = grim({ augment: 'instant-reload' })
  const b = target()
  b.hp = spell(c, 'ultimate').rows[0].value + 0.04 * b.max
  fire(c, b, 'ultimate', 1)
  advance(c, 1, 1.5)
  assert.equal(b.hp, 0)
  assert.equal(c.reloadUntil, 9.5)
  const other = target(6)
  fire(c, other, 'ultimate', 2)
  advance(c, 2, 2.5)
  assert.equal(c.reloadUntil, 0)
  assert.ok(other.hp > 0)
})

test('Instant Reload also rewards a killing Combustion proc when Pyro is ready', () => {
  for (const ready of [true, false]) {
    const a = grim({ augment: 'instant-reload', items: ['combustion'] })
    const b = fighter(5, 500, 'riktor', { level: 6 })
    // The orb itself leaves more than 5% HP. Only Pyro can finish the kill.
    b.hp = spell(a, 'ultimate').rows[0].value + 0.052 * b.max
    if (!ready) a.pyroReady = 5
    fire(a, b, 'ultimate', 1)
    advance(a, 1, 1.5)
    assert.equal(b.hp === 0, ready)
    assert.equal(a.reloadUntil, ready ? 9.5 : undefined)
  }
})
