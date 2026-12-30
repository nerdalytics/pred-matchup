import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { cast, upkeep } from '../combat-effects.js'
import { profileFor } from '../fight-profile.js'
import { catalog, player } from '../match-rules.js'

const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)))
export const db = catalog(
  ...[
    'heroes',
    'items',
    'eternals',
    'strategy',
    'hero-stats',
    'item-stats',
    'abilities',
    'scaling',
    'modifiers',
    'timings',
    'blessings',
    'augments',
    'bat',
    'movement',
    'mobility',
    'recipes',
    'crest-paths',
    'combat',
  ].map(data),
)

export function fighter(index, x, hero, options = {}) {
  const profile = profileFor(db, { ...player(hero), level: 18, ...options })
  // Isolate spell effects from passive regeneration and magical mitigation.
  Object.assign(profile.stats, { healthRegen: 0, manaRegen: 0, magicalArmor: 0 })
  return {
    ...profile,
    index,
    x,
    y: 0,
    hp: profile.stats.health,
    max: profile.stats.health,
    mana: profile.stats.mana,
    heat: 0,
    cd: {},
    ccUntil: 0,
    silenceUntil: 0,
    resets: 0,
    interactions: new Set(),
    ready: new Map(),
    dust: 0,
    plasma: 0,
    activations: 0,
    shots: 0,
    itemFactor: 1,
    damage: 0,
    healing: 0,
    casts: 0,
    shields: [],
    burns: [],
    buffs: [],
    aion: [],
    buff: {},
    debuff: {},
    targets: Array(10).fill(0),
  }
}

export const spell = (a, slot) => a.spells.find((s) => s.slot === slot)
export const fire = (a, b, slot, t, allies = [a], enemies = [b], rng = () => 0) =>
  cast(a, b, spell(a, slot), t, rng, 0.8, allies, 0, enemies)
export const close = (n, expected) => assert.ok(Math.abs(n - expected) < 1e-8, `${n} vs ${expected}`)
export function advance(fighter, start, end) {
  for (let t = start + 0.125; t <= end; t += 0.125) upkeep(fighter, t, 0.125)
}
