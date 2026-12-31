import assert from 'node:assert/strict'
import test from 'node:test'
import { suggestItems } from '../advice.js'
import { buildContext } from '../build-context.js'
import { goalLabels, itemGoal } from '../item-goals.js'
import { skirmish } from '../fight.js'
import { profileFor } from '../fight-profile.js'
import { fightSettings, newMatch, player } from '../match.js'
import { close, db, fighter } from '../qa/fight-fixture.js'
import { decodeMatch, encodeMatch } from '../share.js'
import { rememberShop, shopFor, shopFilters, sortedPicks } from '../shop.js'

test('Burst uses magic mitigation for shield damage even when the attack is physical', () => {
  const m = newMatch()
  m.view = 'In game'
  m.players[0] = {
    ...player('murdock'),
    level: 1,
    ranks: { primary: 0, secondary: 0, alternative: 0, ultimate: 0 },
  }
  m.players[5] = { ...player('kira'), level: 18, items: ['equinox', 'wardens-faith'] }
  const isolated = { ...db, itemStats: { ...db.itemStats, 'demon-edge': {}, 'astral-catalyst': {} } }
  const { value } = itemGoal(isolated, m, 0, 'burst')
  const a = profileFor(isolated, m.players[0])
  const b = profileFor(isolated, m.players[5])
  const raw = 3 * a.stats.attackRate * a.basics[0].value
  for (const [id, rate] of [
    ['demon-edge', 0.45],
    ['astral-catalyst', 0.4],
  ]) {
    const extra = value({ ...m.players[0], items: [id] }) - value(m.players[0])
    close(extra, (rate * raw * 100) / (100 + b.stats.magicalArmor))
  }
})

function matchup() {
  const m = newMatch()
  m.view = 'In game'
  m.role = 'Offlane'
  m.players = [
    'murdock',
    'feng-mao',
    'gideon',
    'faith',
    'kira',
    'akeron',
    'bayle',
    'argus',
    'adele',
    'legion',
  ].map(player)
  m.players[5].role = 'Offlane'
  m.players[0].items = [
    'tainted-rounds',
    'demon-edge',
    'sky-splitter',
    'demolisher',
    'equinox',
    'heretics-blade',
  ]
  m.players[0].crest = 'liberator'
  return m
}
const delta = (goal, id, slot = 1) => goal.evaluate(slot, db.items.get(id))
test('Murdock ranks actual swaps against Akeron without promoting lower damage for team utility', () => {
  const m = matchup()
  const original = structuredClone(m)
  const best = suggestItems(db, m)
  const goal = itemGoal(db, m, 0, 'overpower')
  const picks = suggestItems(db, m, 0, 'overpower')
  assert.equal(goal.context, '20s vs Akeron')
  for (const id of ['elafrost', 'enras-blessing', 'xenia', 'vanguardian', 'lifecore', 'dawnstar']) {
    assert.ok(delta(goal, id).gain < 0, id)
    const card = picks.find((p) => p.entry.id === id)
    assert.ok(!card.swaps.find((o) => o.slot === 1).recommend, id)
  }
  assert.ok(delta(itemGoal(db, m, 0, 'defend'), 'elafrost').gain > 0)
  const swaps = picks.filter((p) => p.swap)
  assert.ok(swaps.length)
  for (const [i, pick] of swaps.entries()) {
    assert.equal(pick.swap, pick.swaps[0])
    assert.deepEqual(pick.goal, goal.evaluate(pick.swap.slot, pick.entry))
    assert.ok(pick.goal.gain >= 1)
    assert.deepEqual(pick.swap.lost, [])
    if (i) assert.ok(swaps[i - 1].goal.gain >= pick.goal.gain)
  }
  assert.notDeepEqual(
    swaps.map((p) => p.entry.id),
    best.map((p) => p.entry.id),
  )
  assert.deepEqual(suggestItems(db, m), best)
  assert.deepEqual(m, original)
  m.players[5].items[0] = 'salvation'
  const shielded = suggestItems(db, m, 0, 'overpower')
  assert.ok(shielded.every((p) => p.swap?.old.id !== 'demon-edge'))
  assert.ok(shielded.some((p) => p.swaps.some((s) => s.lost.includes('anti-shield'))))
})

test('goals value damage, personal recovery and burst resistance separately for each hero', () => {
  const m = matchup()
  m.players[0] = player('murdock')
  m.players[0].level = 18
  const sustain = itemGoal(db, m, 0, 'sustain')
  assert.ok(delta(sustain, 'terminus').gain > delta(sustain, 'lifecore').gain)
  assert.match(delta(sustain, 'terminus').label, /HP\/s/)
  const damage = itemGoal(db, m, 0, 'overpower')
  assert.ok(delta(damage, 'imperator').gain > delta(damage, 'stonewall').gain)
  const survival = itemGoal(db, m, 0, 'defend')
  assert.ok(delta(survival, 'stonewall').gain > delta(survival, 'imperator').gain)
  assert.match(delta(survival, 'equinox').label, /durability/)
  const burst = itemGoal(db, m, 0, 'burst')
  assert.match(burst.context, /3s vs Akeron/)
  m.fight.seconds = 60
  assert.equal(itemGoal(db, m, 0, 'burst'), burst)
  assert.notEqual(itemGoal(db, m, 0, 'overpower'), damage)
  m.players[2].level = 18
  const mage = suggestItems(db, m, 2, 'burst')
  assert.ok(mage[0].goal.gain > 0)
  assert.match(mage[0].goal.context, /Argus/)
  assert.ok(
    mage.find((p) => p.entry.id === 'megacosm').goal.gain >
      mage.find((p) => p.entry.id === 'terminus').goal.gain,
  )
  assert.deepEqual(sortedPicks(db, mage, { order: 'burst' }), mage)
})

test('Sustain credits damage healed by Marrow and discounts it against Blight', () => {
  const m = matchup()
  const a = player('murdock')
  m.players[0] = a
  a.level = 18
  const recovery = () => delta(itemGoal(db, m, 0, 'sustain'), 'imperator').gain
  assert.equal(recovery(), 0)
  a.eternal = 'marrow'
  const full = recovery()
  assert.ok(full > 0)
  a.hp = 30
  const low = recovery()
  assert.ok(low > full)
  m.players[5].items[0] = 'tainted-rounds'
  assert.ok(Math.abs(recovery() - low * 0.55) < 1e-8)
})

test('calculated Overlord stacks protect the slot even when selling improves damage', () => {
  const m = matchup()
  m.players[0].items[1] = 'overlord'
  m.players[0].conditions.devourerLeaders = 3
  const options = suggestItems(db, m, 0, 'overpower').flatMap((p) => p.swaps.filter((s) => s.slot === 1))
  assert.ok(options.some((s) => s.goal.gain >= 1))
  assert.ok(options.every((s) => s.protectedItem && !s.recommend))
})

test('lane, focus, selected seats, peak, opponent gear and health change the scoring snapshot', () => {
  const m = matchup()
  const current = () => itemGoal(db, m, 0, 'overpower')
  const before = current()
  assert.equal(current(), before)
  const cached = delta(before, 'imperator')
  m.players[0].items[5] = ''
  assert.notEqual(current(), before)
  const unarmored = delta(current(), 'the-perforator', 3)
  m.players[5].items[0] = 'stonewall'
  assert.notEqual(delta(current(), 'the-perforator', 3).gain, unarmored.gain)
  m.players[5].items[0] = ''
  m.players[0].items[5] = 'heretics-blade'
  assert.deepEqual(delta(current(), 'imperator'), cached)
  assert.match(itemGoal(db, m, 5, 'burst').context, /Murdock/)
  m.fight.group = { seats: [0, 5, 6], plans: { 0: { target: 6 } } }
  assert.match(current().context, /Bayle/)
  m.fight.group = undefined
  m.fight.enemy = 7
  assert.match(current().context, /Argus/)
  m.fight.enemy = -1
  m.players[0].opponent = 'adele'
  assert.match(current().context, /Adele/)
  m.fight.peak = true
  assert.match(current().context, /Lv 18/)
  m.fight.peak = false
  m.view = 'Draft'
  m.players[0].opponent = 'max'
  m.players[5].role = ''
  assert.match(current().context, /5 enemies.*Lv 18/)
  const trial = buildContext(db, m, 'trial')
  assert.doesNotMatch(itemGoal(db, trial.match, 0, 'defend').context, /Lv 18/)
})

test('goals remain finite across the roster and work with empty opponent seats', () => {
  const m = newMatch()
  assert.equal(itemGoal(db, m, 0, 'burst'), null)
  assert.equal(itemGoal(db, m, 0, 'high'), null)
  for (const id of db.heroes.keys()) {
    m.players[0] = player(id)
    for (const order of Object.keys(goalLabels)) {
      const goal = itemGoal(db, m, 0, order)
      assert.ok(Number.isFinite(delta(goal, 'sky-splitter').gain), id)
      const expected = {
        tank: /example tank.*Steel.*HP/,
        frontline: /mixed damage/,
        support: /Nearby ally/,
        utility: /No enemies entered/,
      }
      assert.match(goal.context, expected[order] ?? /mixed damage|no armor/)
    }
  }
})

test('a shared goal follows the hero and mode, preserving other filters and ordinary sorts', async () => {
  const m = matchup()
  rememberShop(m, 'item', 0, { order: 'az', tier: 'Tier 2', bonus: 'physicalPower' })
  rememberShop(m, 'suggested', 0, { order: 'burst', kind: 'Core' })
  assert.equal(shopFor(m, 'item').order, 'burst')
  rememberShop(m, 'item', 0, { ...shopFor(m, 'item'), order: 'sustain' })
  assert.equal(shopFor(m, 'suggested').order, 'sustain')
  assert.equal(shopFor(m, 'suggested').kind, 'Core')
  assert.equal(shopFor(m, 'item', 5).order, undefined)
  assert.equal(shopFor({ ...m, mode: 'Standard' }, 'suggested').order, undefined)
  const other = await decodeMatch(db, await encodeMatch(m))
  assert.equal(shopFor(other, 'item').order, 'sustain')
  assert.equal(shopFor(other, 'suggested').order, 'sustain')
  rememberShop(other, 'suggested', 0)
  assert.deepEqual(shopFor(other, 'item'), { order: 'az', tier: 'Tier 2', bonus: 'physicalPower' })
  assert.doesNotMatch(shopFilters(db, 'crest'), /Overpower enemy/)
  assert.doesNotMatch(shopFilters(db, 'item', {}, false), /Overpower enemy/)
})

test('Sustain counts Solarblade recovery, including more charges from shorter basic cooldowns', () => {
  const match = newMatch()
  const p = { ...player('kira'), level: 18 }
  match.players[0] = p
  const recovery = itemGoal(db, match, 0, 'sustain')
  const gear = (...items) => recovery.value({ ...p, items })
  assert.equal(gear('ashbringer'), gear())
  assert.ok(gear('solaris') > gear())
  assert.ok(gear('solaris', 'ashbringer') > gear('solaris'))
  const basicOnly = { ...p, ranks: { primary: 0, secondary: 0, alternative: 0, ultimate: 0 } }
  assert.equal(recovery.value({ ...basicOnly, items: ['solaris'] }), recovery.value(basicOnly))
})

test('Bringer of Mercy shortens the wait before Ashbringer and only helps when Mercy is trained', () => {
  const m = newMatch()
  const p = { ...player('kira'), level: 18, items: ['ashbringer', 'solaris', 'imperator'] }
  m.players[0] = p
  const sustain = itemGoal(db, m, 0, 'sustain').value
  const untrained = { ...p, ranks: { primary: 0, secondary: 0, alternative: 0, ultimate: 0 } }
  const augment = 'bringer-of-mercy'
  close(sustain({ ...untrained, augment }), sustain(untrained))
  const mercyOnly = { ...untrained, ranks: { ...untrained.ranks, alternative: 5 } }
  const rate = fighter(0, 0, 'kira', p).stats.attackRate * 0.104
  const interval = Math.log1p(rate * (3.75 - 0.75) * (1 - 0.104)) / rate
  const healing = ((45 + 0.35 * 160) * 1.48) / 2
  close(sustain({ ...mercyOnly, augment }) - sustain(untrained), healing / interval)
})

test('quick comparisons and a fixed 20s fight both credit additional damaging Mercy casts', () => {
  const match = newMatch()
  const p = { ...player('kira'), level: 18, items: ['ashbringer', 'solaris', 'imperator'] }
  match.players[0] = p
  const augmented = { ...p, augment: 'bringer-of-mercy' }
  const fight = fightSettings({ seconds: 20, sides: [{ aim: 100, blink: 'off' }, { blink: 'off' }] })
  function run(build) {
    const a = fighter(0, 0, 'kira', { ...build, hp: 30 })
    const b = fighter(5, 100, 'murdock')
    b.hp = b.max = b.stats.health = 120000
    b.stats.physicalArmor = 0
    b.spells = []
    return skirmish([a, b], fight, 7, undefined, { track: 0 })
  }
  const baseline = run(p)
  const boosted = run(augmented)
  assert.ok(boosted.gear.casts.alternative > baseline.gear.casts.alternative)
  assert.ok(boosted.ours.damage > baseline.ours.damage)
  assert.ok(boosted.ours.healing > baseline.ours.healing)
  for (const goal of ['overpower', 'sustain']) {
    const { value } = itemGoal(db, match, 0, goal)
    assert.ok(value(augmented) > value(p), goal)
  }
})

test('Libellus and Energized need trained casts to improve the quick attack comparison', () => {
  for (const [hero, augment] of [
    ['kwang', 'slayer-of-the-heavens'],
    ['faith', 'libellus'],
  ]) {
    const m = newMatch()
    const base = { ...player(hero), level: 18 }
    m.players[0] = base
    const ranks = { primary: 0, secondary: 0, alternative: 0, ultimate: 0 }
    for (const goal of ['burst', 'overpower']) {
      const { value } = itemGoal(db, m, 0, goal)
      close(value({ ...base, ranks, augment }), value({ ...base, ranks }))
      assert.ok(value({ ...base, augment }) > value(base), `${hero} ${goal}`)
    }
  }
})

test('one Binding Verse adds one noncritical tome in a burst, with more casts over time', () => {
  const m = newMatch()
  const ranks = { primary: 5, secondary: 0, alternative: 0, ultimate: 0 }
  const p = { ...player('faith'), level: 18, ranks, items: ['imperator'] }
  m.players[0] = p
  const withTome = { ...p, augment: 'libellus' }
  const burst = itemGoal(db, m, 0, 'burst').value
  close(burst(withTome) - burst(p), 76)
  const long = itemGoal(db, m, 0, 'overpower').value
  assert.ok(long(withTome) - long(p) > 2 * 76)
})

test('changing the preferred swap keeps its matching counter or synergy explanation', () => {
  const match = newMatch()
  match.players[0] = {
    ...player('murdock'),
    level: 18,
    items: ['imperator', 'sky-splitter', 'tainted-rounds', 'equinox', 'plasma-blade', 'ashbringer'],
  }
  for (const [i, id] of ['steel', 'gadget', 'rampage'].entries()) match.players[i + 5] = player(id)
  const picks = suggestItems(db, match, 0, 'overpower')
  assert.ok(picks.length)
  for (const pick of picks) {
    assert.equal(pick.reason, pick.swaps[0].reason)
    assert.doesNotMatch(pick.reason, /undefined/)
  }
})
