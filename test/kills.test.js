import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { catalog, newMatch, player, restore } from '../match.js'
import { encodeMatch, decodeMatch } from '../share.js'
import { killBonuses, questProgress, xyrisFactor } from '../kills.js'
import { killsPanel, conditions } from '../loadout-view.js'
import { controls, prune, changeChoice } from '../loadout.js'
import { buildStats, replaced } from '../stats.js'
import { preview } from '../stats-view.js'
import { killGroups, killNotes } from '../kills-view.js'

const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)))
const db = catalog(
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
  ].map(data),
)
const total = (p) => buildStats(db, p).total
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} versus ${b}`)
const withGear = (...ids) => {
  const p = player('murdock')
  for (const [i, id] of ids.entries()) p.items[i] = id
  return p
}

test('Xyris counts complete tens of actual units while Bone Collector activates on kill 100', () => {
  const p = player('murdock')
  assert.equal(xyrisFactor(p), 1)
  changeChoice(db, p, 'eternal', 'xyris')
  changeChoice(db, p, 'second', 'bone-collector')
  assert.equal(controls(db, p).filter((f) => f.id === 'unitKills').length, 1)
  for (const [n, ratio] of [
    [0, 1.03],
    [9, 1.03],
    [10, 1.034],
    [99, 1.066],
    [100, 1.07],
    [399, 1.186],
    [400, 1.19],
    [512, 1.19],
  ]) {
    p.conditions = { unitKills: n, creepScore: 710 }
    close(xyrisFactor(p), ratio)
    assert.equal(total(p).critChance ?? 0, n >= 100 ? 10 : 0)
    const html = conditions(db, p)
    assert.match(html, n >= 100 ? /Bone Collector \+10%/ : /kills to \+10%/)
    assert.match(html, n >= 400 ? /cap reached/ : /next at/)
    assert.equal((html.match(/data-kills data-condition="unitKills"/g) || []).length, 1)
  }
  changeChoice(db, p, 'eternal', 'vermis')
  assert.deepEqual(p.conditions, { unitKills: 512 })
  assert.equal(total(p).critChance ?? 0, 0)
  assert.equal(xyrisFactor(p), 1)
})

test('Manta uses only eligible siege and camp leader kills while owned, and Lantern caps independently', () => {
  const p = withGear('manta-scythe', 'luxforge-lantern')
  const power = total(p).physicalPower
  p.conditions = { unitKills: 400 }
  assert.equal(total(p).physicalPower, power)
  Object.assign(p.conditions, { mantaSiege: 6, mantaLeaders: 9, lanternWards: 2, lanternTakedowns: 3 })
  close(total(p).physicalPower, power + 7.5 + 10)
  p.conditions.lanternWards = 30
  close(total(p).physicalPower, power + 7.5 + 30)
  const html = killsPanel(db, p)
  assert.match(html, /Insatiable Harvest \+7\.5/)
  assert.match(html, /Lumos \+30\/30/)
  assert.equal(
    preview(db, p, 0, '').find((r) => r.key === 'physicalPower').to - total(p).physicalPower,
    -37.5,
  )
  const sold = replaced(p, 0, '')
  prune(db, sold)
  assert.deepEqual(sold.conditions, { unitKills: 400, lanternWards: 30, lanternTakedowns: 3 })
})

test('Devourer crosses its stack threshold once, manual confirmed totals take priority', () => {
  const p = withGear('overlord')
  const hp = total(p).health
  p.conditions = { devourerUnits: 83, devourerLeaders: 2, devourerHeroes: 2 }
  assert.equal(total(p).health, hp + 99)
  p.conditions.devourerUnits++
  assert.equal(total(p).health, hp + 225)
  assert.match(killsPanel(db, p), /Devourer · 100 stacks/)
  p.conditions.overlord = 107
  assert.equal(total(p).health, hp + 232)
  assert.match(killsPanel(db, p), /Manual total overrides kills/)
})

test('Font follows its component through assembly, caps at 400 and converts only bonus mana', () => {
  const p = withGear('alchemical-rod')
  const mana = total(p).mana
  p.conditions = { fontUnits: 96, fontLeaders: 1 }
  assert.equal(total(p).mana, mana + 399)
  assert.equal(total(p).magicalPower, 20)
  assert.match(killsPanel(db, p), /399\/400/)
  p.conditions.fontLeaders++
  close(total(p).magicalPower, 20 + 0.03 * (400 + 150))
  const upgraded = replaced(p, 0, 'azure-core')
  prune(db, upgraded)
  assert.equal(killBonuses(upgraded).magic, 400)
  close(total(upgraded).magicalPower, 70 + 0.03 * (400 + 450))
  assert.match(killsPanel(db, upgraded), /400\/400/)
  const other = withGear('soul-chalice')
  other.conditions = { potentLeaders: 27 }
  assert.match(killsPanel(db, other), /Potent Font/)
  const resolved = replaced(other, 0, 'resolution')
  prune(db, resolved)
  close(total(resolved).physicalPower, total(player('murdock')).physicalPower + 40 + 0.025 * (350 + 400))
  const paired = withGear('azure-core', 'alchemical-rod')
  paired.conditions = { fontUnits: 110 }
  assert.equal(total(paired).mana, mana + 450 + 400)
  assert.equal(killGroups(db, paired).length, 2)
})

test('crests show current-stage progress, support spending and recorded healing without changing the selection', () => {
  const p = player('murdock')
  for (const path of db.crestPaths) {
    for (const crest of [path.start, path.middle]) {
      p.crest = crest
      p.conditions = { unitKills: 500 }
      assert.equal(questProgress(db, p).value, 0)
      const group = killGroups(db, p).find((g) => g.id === crest)
      for (const f of group.fields) p.conditions[f.id] = f.range
      assert.equal(questProgress(db, p).value, path.amount)
      assert.match(killsPanel(db, p), /This stage/)
      assert.equal(p.crest, crest)
    }
  }
  p.crest = 'marksman-crest'
  p.conditions = { 'marksman-crestKills': 45, 'marksman-crestHits': 14, unitKills: 130 }
  assert.equal(questProgress(db, p).value, 149)
  p.crest = 'sharpshooter-crest'
  prune(db, p)
  assert.deepEqual(p.conditions, { unitKills: 130 })
  assert.equal(questProgress(db, p).value, 0)
  p.crest = 'eviscerator'
  assert.equal(questProgress(db, p), undefined)
})

test('economy notes remain separate from combat stats and full-restore effects', () => {
  const p = withGear('orb-of-growth', 'lucky-feather')
  const before = total(p)
  p.conditions = {
    growthUnits: 50,
    growthLeaders: 3,
    growthTakedowns: 3,
    featherUnits: 1,
    featherHeroes: 1,
    featherSpecial: 2,
  }
  assert.match(killsPanel(db, p), /495\/500 XP/)
  assert.match(killsPanel(db, p), /Profiteer \+75 gold/)
  p.conditions.growthUnits++
  assert.match(killsPanel(db, p), /Return to base to evolve/)
  assert.deepEqual(total(p), before)
  changeChoice(db, p, 'eternal', 'weald')
  changeChoice(db, p, 'first', 'forage')
  p.conditions.forageKills = 21
  assert.match(killNotes(db, p, 'match').join(' '), /63 gold and XP/)
  changeChoice(db, p, 'eternal', 'krix')
  changeChoice(db, p, 'first', 'voracity')
  p.conditions.unitKills = 23
  assert.match(killsPanel(db, p), /Voracity \+46 gold/)
  changeChoice(db, p, 'eternal', 'aion')
  changeChoice(db, p, 'first', 'bottomless-vial')
  p.conditions.riverBuffs = 3
  assert.match(killsPanel(db, p), /Vial \+15 magical power/)
  assert.equal(total(p).magicalPower, before.magicalPower + 15)
})

test('links preserve independent counters for unknown seats, trial builds and opponents', async () => {
  const m = newMatch()
  m.players[2].conditions.unitKills = 44
  m.players[5] = withGear('manta-scythe')
  m.players[5].conditions = { unitKills: 102, mantaSiege: 3, mantaLeaders: 7 }
  m.trial.conditions = { unitKills: 300 }
  assert.deepEqual(await decodeMatch(db, await encodeMatch(m)), m)
  m.players[5].conditions = { unitKills: -1, mantaSiege: 2.5, mantaLeaders: 100001, creepScore: 500 }
  assert.deepEqual(restore(db, m).players[5].conditions, {})
})
