import assert from 'node:assert/strict'
import test from 'node:test'
import { isDeepStrictEqual } from 'node:util'
import combat from '../data/combat.json' with { type: 'json' }
import heroStats from '../data/hero-stats.json' with { type: 'json' }
import history from '../data/patch-history.json' with { type: 'json' }
import scaling from '../data/scaling.json' with { type: 'json' }
import timings from '../data/timings.json' with { type: 'json' }
import { player } from '../match.js'
import { calculate } from '../scaling.js'
import { baseStats } from '../stats.js'

const version = '1.19.1'
const changes = Object.entries(history.heroes).flatMap(([hero, rows]) =>
  rows.filter((row) => row.version === version).map((row) => ({ hero, ...row })),
)

// History is newest first. A later change supersedes only that stat on that ability.
const name = (stat) => stat.toLowerCase().replace(/^base /, '')
function current({ hero, slot, stat }) {
  const latest = history.heroes[hero].find((r) => r.slot === slot && name(r.stat) === name(stat))
  return latest.version === version
}

test('1.19.1 base stats and growth reach the correct level 18 totals, including Faith', () => {
  const fields = {
    'Health Growth': ['growth', 'health'],
    'Physical Power': ['base', 'physicalPower'],
    'Attack Speed': ['base', 'attackSpeed'],
    'Attack Speed Growth': ['growth', 'attackSpeed'],
  }
  const general = changes.filter((r) => r.slot === 'general')
  assert.equal(general.length, 23)
  for (const { hero, stat, after } of general.filter(current)) {
    const [group, key] = fields[stat]
    const profile = heroStats[hero]
    const expected = Number(after)
    assert.equal(profile[group][key], expected, `${hero} ${stat}`)
    if (group === 'growth') {
      assert.equal(baseStats(profile, 18)[key], profile.base[key] + 17 * expected, `${hero} ${stat}`)
    }
  }
})

function coefficient(stat) {
  if (stat.endsWith('Magical Power Scaling')) return 'magicalPower'
  if (stat.endsWith('Bonus Physical Power Scaling')) return 'bonusPower'
  if (stat.endsWith('Total Physical Power Scaling')) return 'power'
}

test('1.19.1 damage, healing and scaling match the published ranks and cite the hotfix', () => {
  const formulas = changes.filter((r) => /(?:Damage|Damage Per Stack|Healing|Heal|Scaling)$/.test(r.stat))
  assert.equal(formulas.length, 71)
  const url = history.patches[version].url
  assert.equal(timings.patches[version].url, url)
  for (const { hero, slot, stat, after } of formulas.filter(current)) {
    const key = coefficient(stat)
    const ranks = after.replaceAll('%', '').split('/').map(Number)
    const expected = ranks.length === 1 ? ranks[0] : ranks
    const message = `${hero} ${slot} · ${stat} ${after}`
    const row = scaling[hero][slot].find((r) => isDeepStrictEqual(key ? r.terms[key] : r.base, expected))
    assert.ok(row, message)
    const sources = [row.source, ...(row.also ?? [])].map((s) => timings.patches[s]?.url ?? s)
    assert.ok(sources.includes(url), `Missing ${version} source for ${message}`)
  }
})

test('1.19.1 crowd control and cooldown changes reach the fight simulation', () => {
  // These five require a charge, consuming marks or leaving a zone. See data/cc.md.
  const conditional = new Set([
    'boris secondary',
    'maco alternative',
    'muriel alternative',
    'revenant secondary',
    'sevarog secondary',
  ])
  const timers = changes.filter((r) =>
    /(?:Stun|Root|Suspension|Fear|Silence) Duration|^Cooldown$/.test(r.stat),
  )
  assert.equal(timers.length, 20)
  for (const { hero, slot, stat, after } of timers.filter(current)) {
    const key = `${hero} ${slot}`
    if (conditional.has(key)) continue
    const spell = combat[hero][slot]
    const seconds = after.split('/').map((value) => Number.parseFloat(value))
    const actual = stat === 'Cooldown' ? spell.cooldown : (spell.stun ?? spell.control?.duration)
    assert.deepEqual(actual, seconds, key)
  }
})

test('Dusk applies bonus physical power per Vengeance stack and leaves the initial hit flat', () => {
  const dusk = history.heroes.kira.filter((r) => r.slot === 'primary')
  const p = player('kira')
  const base = heroStats.kira.base
  const total = { ...base, physicalPower: base.physicalPower + 100 }
  const damage = (stat) =>
    dusk
      .find((r) => r.stat === stat)
      .after.split('/')
      .map(Number)
  const stacks = damage('Damage Per Stack')
  for (const [i, initial] of damage('Base Damage').entries()) {
    p.ranks.primary = i + 1
    const rows = calculate({ scaling, timings }, p, { base, total, effects: [] })
    const hits = rows.filter((r) => r.slot === 'primary' && r.kind === 'physical')
    assert.equal(hits.find((r) => r.label === 'Initial damage')?.value, initial)
    assert.equal(hits.find((r) => r.label === 'Per Vengeance stack')?.value, stacks[i] + 15)
  }
})
