import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { timedChoice } from '../fight-scope.js'
import { attackInterval, basic, cast, crest, heal, pulses, upkeep } from '../combat-effects.js'
import { createSimulator, simulate, skirmish } from '../fight.js'
import { fightResults } from '../fight-view.js'
import { assumedLevel, basicHit, duelSeats, hitValue, profileFor, sampleTeams } from '../fight-profile.js'
import { canDelay, changeGroup, normalizeGroup, seats } from '../lineup.js'
import { catalog, fightSettings, newMatch, player } from '../match.js'
import { openingTargets } from '../position.js'
import { decodeMatch, encodeMatch } from '../share.js'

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
    'combat',
  ].map(data),
)
const build = (hero, options = {}) => profileFor(db, { ...player(hero), level: 18, ...options })
const spell = (a, slot) => a.spells.find((s) => s.slot === slot)

// Visible builds at 18:38, with default settings and no unreported upgrades.
function offlaneMatch() {
  const m = newMatch()
  m.role = 'Offlane'
  const lanes = [m.role, 'Jungle', 'Midlane', 'Support', 'Carry']
  const rows = [
    ['murdock', 13, 'liberator', 'xyris', 'ruination', 'tainted-rounds'],
    ['aurora', 11, 'tempest', 'krix', 'magnify'],
    ['morigesh', 12, 'soulbearer', 'vesh', 'voidbinder'],
    ['narbash', 11, 'sanctification', 'exarch', 'truesilver-bracelet', 'tainted-totem'],
    ['skylar', 11, 'ortus', 'weald', 'plasma-blade', 'necrosis'],
    ['yurei', 15, 'abyssal-dart', 'marrow', 'mindrazor', 'mutilator', 'infernum'],
    ['khaimera', 10, 'razorback', 'lotus', 'malady', 'draconum'],
    ['howitzer', 13, 'epoch', 'vesh', 'voidbinder', 'combustion'],
    ['phase', 10, 'tranquility', 'exarch', 'marshal'],
    ['grim-exe', 10, 'pacifier', 'vermis', 'lightning-hawk'],
  ]
  m.players = rows.map(([hero, level, crest, eternal, ...items], seat) => {
    const p = player(hero)
    Object.assign(p.items, items)
    return { ...p, level, crest, eternal, role: seat ? lanes[seat % 5] : '' }
  })
  return m
}

test('the 18:38 offlane replay accounts for both openings and preserves points when sides swap', (t) => {
  const m = offlaneMatch()
  const result = simulate(db, m)
  const { team, duel, trials } = result
  for (const { points } of [duel, team]) {
    assert.ok(points >= 0 && points <= trials)
    assert.ok(Number.isInteger(2 * points))
  }
  assert.equal(duel.openings, undefined)
  const { nearby, split } = team.openings
  assert.equal(nearby.trials, trials / 2)
  assert.equal(split.trials, trials / 2)
  assert.equal(nearby.points + split.points, team.points)
  const card = fightResults(db, m, result)
  const events = duel.fighters[1].interactions
  assert.ok(events['Severance reset on Soul Rip'] > 0 && events['Severance reset on Soul Rip'] <= 1)
  assert.match(card.players, /Severance reset on Soul Rip · \d+%/)
  assert.match(card.players, /Soulstorm completed/)
  assert.match(card.team, /Murdock.*1v1.*Yurei/)
  assert.match(card.summary, /Nearby targets.*Split targets/)
  const group = normalizeGroup({ seats: m.players.map((_, i) => i), edit: 5, plans: {} })
  const full = simulate(db, { ...m, fight: { ...m.fight, group } }).duel
  const yurei = full.fighters.find((f) => f.seat === 5)
  assert.equal(full.points, team.points)
  // Keep the observed scores, control times and completions in the test report.
  // The isolated Soulstorm tests exercise the stun and reset rules directly.
  for (const [mode, score, actor] of [
    ['1v1', duel, duel.fighters[1]],
    ['5v5', full, yurei],
  ]) {
    assert.ok(actor.longest <= actor.disabled && actor.disabled + actor.interrupted <= m.fight.seconds)
    const casts = Math.round(trials * (actor.interactions?.['Soulstorm completed'] ?? 0))
    t.diagnostic(
      `18:38 ${mode} · Murdock side ${score.points}/${trials} points · Yurei completed ${casts} Soulstorms and averaged ${actor.disabled.toFixed(2)}s disabled`,
    )
  }
  const flipped = simulate(db, { ...m, players: [...m.players.slice(5), ...m.players.slice(0, 5)] })
  for (const key of ['team', 'duel']) {
    assert.equal(result[key].points + flipped[key].points, trials)
    assert.equal(result[key].win + flipped[key].win, 100)
  }
})

test('split openings choose independent opponents without overriding a protector or focus order', () => {
  const players = [0, 1, 2, 3, 5, 6].map((index) => ({ index, side: Number(index >= 5), style: 'auto' }))
  players[2].support = true
  players[3].focus = 5
  const rolls = [0.1, 0.9, 0.3, 0.65]
  assert.equal(
    openingTargets(players, () => rolls.shift()),
    true,
  )
  // The target plans must differ even when both sets of fights produce the same score.
  assert.deepEqual(
    players.map((p) => p.opening),
    [5, 6, undefined, undefined, 1, 2],
  )
  assert.equal(players[3].focus, 5)
  assert.equal(rolls.length, 0)
})

test('paired openings give identical teams equal points', () => {
  const m = offlaneMatch()
  m.players.splice(5, 5, ...m.players.slice(0, 5))
  m.players[5] = { ...m.players[5], role: m.role }
  const { team, duel } = simulate(db, m, 12)
  assert.equal(team.win, 50)
  assert.equal(duel.win, 50)
})

test('all ten heroes can trigger linked effects in the replay and ordered attacks keep the 5v5 baseline', () => {
  const m = offlaneMatch()
  const run = createSimulator(db, 24)
  const seats = m.players.map((_, i) => i)
  m.fight.group = normalizeGroup({ seats, plans: {} })
  const automatic = run(m)
  assert.equal(automatic.duel.points, automatic.team.points)
  for (const fighter of automatic.duel.fighters) {
    const rates = Object.values(fighter.interactions ?? {})
    assert.ok(rates.length, m.players[fighter.seat].hero)
    for (const rate of rates) assert.ok(rate > 0 && rate <= 1 && Number.isInteger(rate * 24))
  }
  m.fight.group = normalizeGroup({ seats, plans: { 5: { target: 0 } } })
  const ordered = run(m)
  assert.deepEqual(ordered.team, automatic.team)
  assert.equal(ordered.duel.fighters[5].target, 0)
  assert.match(fightResults(db, m, ordered).players, /Hyperflux shared through Link/)
})

test('a late gank leaves the opening duel untouched and explicit orders cannot split automatically', () => {
  const m = offlaneMatch()
  const duel = simulate(db, m, 8).duel
  m.fight.group = normalizeGroup({ seats: [0, 1, 5], plans: { 1: { at: 21 } } })
  const delayed = simulate(db, m, 8).duel
  assert.equal(delayed.openings, undefined)
  assert.deepEqual(delayed.ours, duel.ours)
  assert.deepEqual(delayed.theirs, duel.theirs)
  m.fight.group = normalizeGroup({ seats: [0, 1, 5], plans: { 5: { target: 0 } } })
  assert.equal(simulate(db, m, 8).duel.openings, undefined)
})

test('a sweep shows point counts and even a single tie stays visible', () => {
  const m = offlaneMatch()
  const result = simulate(db, m, 4)
  result.trials = 120
  Object.assign(result.team, { win: 100, points: 120 })
  for (const points of [0, 120]) {
    Object.assign(result.duel, { win: points ? 100 : 0, points })
    const { team, duel } = fightResults(db, m, result)
    assert.match(team, /Your team <b>120\/120<\/b>.*<b>0\/120<\/b> Enemy team/)
    assert.ok(duel.includes(`Murdock <b>${points}/120</b>`))
    assert.ok(duel.includes(`<b>${120 - points}/120</b> Yurei`))
  }
  result.team.points = 119.5
  assert.match(fightResults(db, m, result).team, /&gt;99%.*&lt;1%/)
  m.fight.group = { seats: [0, 1, 5], plans: {} }
  assert.doesNotMatch(fightResults(db, m, result).team, /1v1/)
  assert.match(fightResults(db, m, null).team, /50%/)
})

test('duel defaults follow the active hero and recorded role unless the seats were explicitly selected', () => {
  const m = newMatch()
  assert.deepEqual(duelSeats(m), [0, 5])
  m.players[0] = player('murdock')
  m.players[1] = { ...player('grux'), role: 'Jungle' }
  m.players[5] = player('steel')
  m.players[7] = { ...player('khaimera'), role: 'Jungle' }
  m.players[9] = { ...player('sparrow'), role: 'Carry' }
  assert.deepEqual(duelSeats(m), [0, 9])
  m.active = 1
  assert.deepEqual(duelSeats(m), [1, 7])
  m.active = 7
  assert.deepEqual(duelSeats(m), [0, 7])
  m.fight.ally = 1
  m.fight.enemy = 5
  assert.deepEqual(duelSeats(m), [1, 5])
})

test('trial picks respect bans, existing heroes, roles and reported levels without changing the scoreboard', () => {
  const m = newMatch()
  m.bans = ['steel', 'sparrow', 'narbash', 'wraith']
  assert.equal(assumedLevel(m), 1)
  m.players[3] = { ...player('grux'), level: 12 }
  m.players[5] = { ...player('muriel'), level: 7, role: 'Support' }
  Object.assign(m.players[9], { role: 'Midlane', level: 4 })
  const copy = structuredClone(m)
  assert.equal(assumedLevel(m), 10)
  for (const n of [0, 0.5, 0.999]) {
    const picks = sampleTeams(db, m, () => n)
    assert.equal(new Set(picks.map((p) => p.hero)).size, 10)
    assert.ok(picks.every((p) => !m.bans.includes(p.hero)))
    assert.ok(db.heroes.get(picks[0].hero).roles.includes(m.role))
    assert.ok(db.heroes.get(picks[9].hero).roles.includes('Midlane'))
    assert.equal(picks[0].role, m.role)
    assert.equal(picks[9].role, 'Midlane')
    assert.ok(picks.slice(1, 5).some((p) => p.role === 'Support'))
    assert.equal(picks[0].level, 10)
    assert.equal(picks[9].level, 4)
    assert.ok(db.heroes.get('grux').roles.includes(picks[3].role))
    assert.deepEqual(picks[3], { ...m.players[3], role: picks[3].role, suggestedLane: true })
    for (const start of [0, 5]) assert.equal(new Set(picks.slice(start, start + 5).map((p) => p.role)).size, 5)
    assert.deepEqual(picks[5], m.players[5])
  }
  assert.deepEqual(m, copy)
  m.fight.peak = true
  assert.ok(sampleTeams(db, m, () => 0.5).every((p) => p.level === 18))
  assert.deepEqual(m.players, copy.players)
})

test('empty, partial and full matches give repeatable team and duel estimates without leaking trial state', () => {
  const m = newMatch()
  m.bans = ['narbash', 'rampage', 'the-fey', 'dekker']
  const lineup = [
    'murdock',
    'steel',
    'gadget',
    'grux',
    'khaimera',
    'sparrow',
    'muriel',
    'gideon',
    'sevarog',
    'countess',
  ]
  for (const count of [0, 4, 10]) {
    for (let i = 0; i < count; i++) m.players[i] = { ...player(lineup[i]), level: 12 }
    if (count)
      Object.assign(m.players[0], {
        eternal: 'vermis',
        minors: ['mechadrive', 'breach'],
        items: ['sky-splitter', 'imperator', 'dust-devil', 'tainted-rounds', 'vanquisher', 'demolisher'],
        crest: 'eviscerator',
      })
    if (count === 10) {
      const picks = sampleTeams(db, m, () => 0)
      for (const [i, p] of picks.entries()) {
        assert.ok(p.role)
        const { suggestedLane, ...original } = p
        assert.equal(!!suggestedLane, i !== 0)
        assert.deepEqual({ ...original, role: '' }, m.players[i])
      }
    }
    const snapshot = structuredClone(m)
    const result = simulate(db, m, 4)
    assert.equal(result.trials, 4)
    for (const { win, eliminated, ours, theirs } of [result.team, result.duel]) {
      for (const pct of [win, eliminated]) assert.ok(pct >= 0 && pct <= 100)
      for (const side of [ours, theirs]) {
        assert.ok(Object.values(side).every(Number.isFinite))
        assert.ok(side.casts + side.shots > 0)
      }
      if (count) assert.ok(ours.activations > 0)
    }
    assert.deepEqual(simulate(db, m, 4), result)
    assert.deepEqual(m, snapshot)
  }
})

test('every hero has a finite basic, spell costs, cooldowns and a playable fight, including augment variants', () => {
  const target = build('rampage', { crest: 'razorback' })
  for (const hero of db.heroes.keys()) {
    for (const augment of ['', ...db.augments[hero].map((a) => a.id)]) {
      const a = build(hero, { augment })
      for (const s of a.spells) {
        assert.ok(Number.isFinite(s.cooldown) && s.cooldown >= 0, `${hero} ${augment}`)
        assert.ok(Number.isFinite(s.cost) && s.cost >= 0, `${hero} ${augment}`)
        assert.ok(
          s.rows.every((r) => Number.isFinite(r.raw)),
          `${hero} ${augment}`,
        )
      }
    }
    for (const level of [1, 18]) {
      const a = build(hero, { level })
      const damage = basicHit(
        { ...a, max: a.stats.health, hp: a.stats.health, shots: 1, buff: {} },
        { hp: 2000, max: 2000 },
      )
      assert.ok(Number.isFinite(damage) && damage > 0, hero)
      const { ours, theirs } = skirmish([a, target], fightSettings(), 787)
      for (const side of [ours, theirs]) assert.ok(Object.values(side).every(Number.isFinite), hero)
    }
  }
})

test('automatic leveling respects manual overrides and rank-dependent augment cooldowns', () => {
  const augment = 'tyrant-of-thorns'
  const first = build('adele', { level: 1, augment })
  const last = build('adele', { augment })
  assert.deepEqual(first.p.ranks, { primary: 1 })
  assert.equal(last.p.ranks.ultimate, 3)
  assert.ok(spell(first, 'primary').cooldown > spell(last, 'primary').cooldown)
  const manual = build('adele', { augment, ranks: { primary: 1, ultimate: 0 } })
  assert.equal(spell(manual, 'primary').cooldown, spell(first, 'primary').cooldown)
  assert.equal(spell(manual, 'ultimate'), undefined)
})

const duel = [build('murdock', { level: 1 }), build('steel', { level: 1 })]
const run = (seconds, blink = 'off', terrain = 'open') =>
  skirmish(
    duel,
    fightSettings({
      seconds,
      sides: [
        { blink, aim: 100 },
        { blink, aim: 100 },
      ],
      terrain,
    }),
    483,
  )

test('scoring compares survivors first, then remaining health fractions, with half a point for ties', () => {
  // One tick without spells or hits leaves the starting health unchanged.
  const settings = { ...fightSettings(), seconds: 0.125 }
  for (const side of settings.sides) side.aim = 0
  function score(ours, theirs) {
    const profiles = []
    const seats = []
    for (const [side, team] of [ours, theirs].entries()) {
      for (const [i, hp] of team.entries()) {
        const seat = 5 * side + i
        seats.push(seat)
        const profile = build('murdock', { level: 1, hp })
        profile.spells = []
        profile.stats.health = side ? 2000 : 1000
        profiles[seat] = profile
      }
    }
    return skirmish(profiles, settings, 483, { seats, plans: {} }).score
  }
  assert.equal(score([50], [50]), 0.5)
  assert.equal(score([75], [50]), 1)
  assert.equal(score([50], [75]), 0)
  assert.equal(score([25, 25], [100]), 1)
  assert.equal(score([100], [25, 25]), 0)
})

test('a short fight scores survivors, a longer one allows elimination and exposes movement decisions', () => {
  assert.equal(fightSettings().seconds, 20)
  const short = run(5),
    long = run(60)
  assert.equal(short.elimination, false)
  assert.equal(long.elimination, true)
  assert.ok(short.ours.shots < long.ours.shots)
  assert.equal(long.score, long.ours.alive)
  assert.equal(long.ours.blinks + long.theirs.blinks, 0)
  assert.equal(run(5, 'engage').ours.blinks, 1)
  assert.equal(run(5, 'escape').ours.blinks, 0)
  assert.equal(run(60, 'escape').ours.blinks, 1)
  assert.notDeepEqual(run(60, 'off', 'cliffs'), long)
})

test('lower aim and enemy jumps reduce basic hits across the same seeds', () => {
  function landed(aim, jumps) {
    const settings = fightSettings({
      seconds: 5,
      sides: [
        { aim, blink: 'off' },
        { jumps, blink: 'off' },
      ],
    })
    let hits = 0
    for (let i = 0; i < 20; i++) hits += skirmish(duel, settings, 483 + i).ours.shots
    return hits
  }
  const clean = landed(100, false)
  assert.ok(landed(100, true) < clean)
  assert.ok(landed(40, false) < clean)
})

// Isolate single hits and expiry boundaries from the timing and aim of a trial.
function actor(hero, options = {}) {
  const profile = build(hero, options)
  const { p, stats } = profile
  return {
    ...profile,
    hp: (stats.health * p.hp) / 100,
    max: stats.health,
    mana: stats.mana ?? 0,
    itemFactor: 1,
    cd: {},
    ccUntil: 0,
    silenceUntil: 0,
    crestReady: 0,
    shields: [],
    burns: [],
    buffs: [],
    buff: {},
    debuff: {},
    combo: [],
    ready: new Map(),
    aion: [],
    heat: 0,
    shots: 0,
    casts: 0,
    damage: 0,
    healing: 0,
    procs: 0,
    resets: 0,
    refunds: 0,
    activations: 0,
    dust: 0,
    plasma: 0,
    flame: 0,
    flames: 0,
    pierce: 0,
  }
}
const strike = (a, b, t) => basic(a, b, t, () => 0.999)
const fire = (a, b, slot, t = 0, minute = 0) => cast(a, b, spell(a, slot), t, () => 0, 1, [a], minute)

test('Dusk needs live Vengeance on its target and deals the base once plus damage for each stack', () => {
  const kira = actor('kira', { level: 1, ranks: { primary: 1 } })
  const marked = actor('steel')
  const other = actor('steel')
  marked.stats.physicalArmor = other.stats.physicalArmor = 0
  const mana = kira.mana
  fire(kira, marked, 'primary')
  assert.equal(kira.casts, 0)
  strike(kira, marked, 0)
  fire(kira, other, 'primary', 0.1)
  assert.equal(kira.mana, mana)
  assert.equal(other.hp, other.max)
  const before = marked.hp
  fire(kira, marked, 'primary', 0.5)
  assert.ok(Math.abs(before - marked.hp - (45 + 7) * 1.0075) < 1e-8)
  assert.equal(kira.casts, 1)

  const expired = actor('kira')
  strike(expired, other, 0)
  fire(expired, other, 'primary', 3.5)
  assert.equal(expired.casts, 0)
})

test('Mercy adds three stacks and Dusk scales bonus power per stack, with one refund per lethal cast', () => {
  const kira = actor('kira', { items: ['plasma-blade'] })
  const first = actor('steel')
  const second = actor('steel')
  const unmarked = actor('steel')
  first.stats.physicalArmor = 0
  strike(kira, first, 0)
  fire(kira, first, 'alternative', 1)
  strike(kira, second, 2)
  second.hp = 1
  const hp = first.hp
  const mana = kira.mana
  const dusk = spell(kira, 'primary')
  const bonus = kira.stats.physicalPower - kira.base.physicalPower
  assert.ok(bonus > 0)
  cast(kira, first, dusk, 4, () => 0, 1, [kira], 0, [first, second, unmarked])
  const damage = (125 + 4 * (15 + 0.15 * bonus)) * 1.03
  assert.ok(Math.abs(hp - first.hp - damage) < 1e-8)
  assert.equal(unmarked.hp, unmarked.max)
  assert.equal(second.hp, 0)
  assert.equal(kira.cd.primary, 4)
  assert.equal(kira.mana, mana - dusk.cost * 0.65)
})

test('Vermis needs three timely basics on one target while Mechadrive refunds remaining cooldown on each hit', () => {
  const a = actor('murdock', { eternal: 'vermis', minors: ['mechadrive', 'breach'] })
  const b = actor('steel'),
    c = actor('grux')
  assert.ok(timedChoice(a.p.eternal) && a.p.minors.every(timedChoice))
  a.cd.secondary = 11
  strike(a, b, 1)
  assert.equal(a.cd.secondary, 10)
  strike(a, b, 2)
  strike(a, c, 3)
  strike(a, c, 6)
  strike(a, c, 7)
  assert.equal(a.procs, 0)
  strike(a, c, 8)
  assert.equal(a.procs, 1)
  assert.equal(a.refunds, 6)
  fire(a, b, 'ultimate', 9)
  upkeep(a, 9.625, 0.125)
  assert.equal(b.breach, undefined)
  upkeep(a, 9.75, 0.125)
  assert.equal(b.breach, 13.75)
  const hp = b.hp
  strike(a, b, 10)
  const during = hp - b.hp
  const next = b.hp
  strike(a, b, 14)
  assert.ok(during > next - b.hp)
})

test('healing reduction, thorns and bleeding expire, and healing cannot revive a defeated hero', () => {
  const a = actor('grux', { items: ['tainted-rounds', 'basilisk'], hp: 60 })
  a.corrodes = true
  const b = actor('steel', { items: ['tainted-guard'], hp: 50 })
  strike(a, b, 0)
  assert.equal(a.blight, 3)
  assert.equal(b.corrode, 1)
  assert.equal(b.blight, 3)
  heal(b, 100, 1)
  assert.equal(Math.round(b.healing), 55)
  heal(b, 100, 3)
  assert.equal(Math.round(b.healing), 155)
  const damage = a.damage
  upkeep(a, 1, 1)
  upkeep(b, 1, 1)
  assert.ok(b.damage > 0 && a.damage > damage)
  upkeep(a, 5, 1)
  upkeep(b, 5, 1)
  assert.equal(a.burns.length + b.burns.length, 0)
  b.hp = 0
  heal(b, 100, 6)
  assert.equal(b.hp, 0)
})

test('Krix has a per-target cooldown, and Knell stacks cap and expire', () => {
  const a = actor('grux', { eternal: 'krix', hp: 50 })
  const b = actor('steel', { eternal: 'knell' })
  strike(a, b, 0)
  assert.ok(a.max > a.stats.health && a.healing > 0)
  const max = a.max
  strike(a, b, 1)
  assert.equal(a.max, max)
  strike(a, actor('sparrow'), 2)
  assert.ok(a.max > max)
  for (let i = 0; i < 5; i++) strike(b, a, i)
  assert.equal(a.rustStacks, 4)
  strike(b, a, 9)
  assert.equal(a.rustStacks, 1)
})

test('Eden uses the selected stance, primary augment and ultimate reset', () => {
  const b = actor('steel')
  for (const [melee, augment] of [
    [0, 'focal-lens'],
    [1, 'kinetic-waltz'],
  ]) {
    const a = actor('eden', { augment, conditions: { melee } })
    assert.equal(a.melee, Boolean(melee))
    assert.ok(spell(a, 'primary').rows.every((r) => r.label.startsWith(melee ? 'Melee' : 'Ranged')))
    fire(a, b, 'primary')
    assert.ok(a.heat > 0)
    assert.ok(a.cd.primary < spell(a, 'primary').cooldown)
    if (!melee) assert.equal(b.lens, 4)
  }
  const a = actor('eden', { augment: 'limit-break-echo' })
  a.cd = { primary: 10, alternative: 15, secondary: 20 }
  a.heat = 300
  fire(a, b, 'ultimate', 1)
  assert.equal(a.heat, 0)
  assert.equal(a.resets, 1)
  for (const k of ['primary', 'secondary', 'alternative']) assert.equal(a.cd[k], 1)
})

test('Wraith detonates a mark once and Vesh burn increases with match minute', () => {
  function shoot(minute, delay) {
    const a = actor('wraith', { eternal: 'vesh', items: ['megacosm', 'magnify'] })
    const b = actor('steel')
    fire(a, b, 'primary', 0, minute)
    const burn = b.burns.find((r) => r.key === 'vesh').dps
    assert.equal(a.nanites.get(b), 3.5)
    fire(a, b, 'alternative', delay, minute)
    if (delay < 3.5) assert.equal(a.nanites.has(b), false)
    return { burn, damage: a.damage }
  }
  const before = shoot(0, 1)
  assert.ok(before.damage > shoot(0, 4).damage)
  assert.ok(shoot(30, 1).burn > before.burn)
})

test('Liberator waits for impairment, clears it and grants a temporary shield', () => {
  const a = actor('murdock', { crest: 'liberator' }),
    b = actor('steel')
  crest(a, b, 0, [a])
  assert.equal(a.activations, 0)
  fire(b, a, 'ultimate')
  assert.equal(a.ccUntil, 0)
  upkeep(b, 1, 0.125)
  assert.equal(a.ccUntil, 2.75)
  crest(a, b, 1, [a])
  assert.equal(a.ccUntil, 0)
  assert.equal(a.activations, 1)
  const shield = a.shields[0].amount
  strike(b, a, 2)
  assert.ok(a.shields[0].amount < shield)
  upkeep(a, 4, 0.125)
  assert.equal(a.shields.length, 0)
})

test('Eviscerator boosts attack speed temporarily and Time Flux Band resets basic skills only after its delay', () => {
  const a = actor('murdock', { crest: 'eviscerator' }),
    b = actor('gadget', { crest: 'time-flux-band' })
  const interval = attackInterval(a, 0)
  crest(a, b, 0, [a])
  assert.ok(attackInterval(a, 1) < interval)
  upkeep(a, 6, 0.125)
  assert.equal(attackInterval(a, 6), interval)
  b.cd = { primary: 8, ultimate: 40 }
  b.mana = 0
  crest(b, a, 0, [b])
  upkeep(b, 3, 0.125)
  assert.equal(b.cd.primary, 8)
  const mana = b.mana
  upkeep(b, 4, 0.125)
  assert.equal(b.cd.primary, 4)
  assert.equal(b.cd.ultimate, 40)
  assert.ok(b.mana > mana)
})

test('Tempest heals on its pulse, Fire Blossom requires proximity and both respect the tick timer', () => {
  const a = actor('steel', { crest: 'tempest', items: ['fire-blossom'], hp: 50 }),
    b = actor('grux')
  crest(a, b, 0, [a])
  pulses(a, b, 0, 800)
  const damage = a.damage
  assert.ok(damage > 0 && a.healing > 0)
  pulses(a, b, 0.5, 800)
  assert.equal(a.damage, damage)
  pulses(a, b, 0.5, 200)
  assert.ok(a.damage > damage)
  const close = a.damage
  pulses(a, b, 0.75, 200)
  assert.equal(a.damage, close)
})

test('each hit uses live health, missing health, current target HP and temporary power', () => {
  const a = actor('murdock'),
    b = actor('steel')
  a.max = 500
  a.hp = 400
  b.max = 1000
  b.hp = 750
  a.buff.power = 0.1
  const terms = [
    'health',
    'missingHealth',
    'targetHealth',
    'targetCurrentHealth',
    'targetMissingHealth',
    'bonusPower',
  ].map((field) => ({ field, input: 0, rate: 100 }))
  const row = { raw: 0, terms, factor: 1 }
  assert.equal(hitValue(row, a, b), 500 + 100 + 1000 + 750 + 250 + 0.1 * a.stats.physicalPower)
  b.hp = 200
  assert.equal(hitValue({ ...row, terms: [terms[3]] }, a, b), 200)
})

test('Weald triggers on low health, Thraex marks one target and Exodus exposure expires', () => {
  const a = actor('murdock', { eternal: 'weald', crest: 'exodus' })
  const b = actor('steel', { eternal: 'thraex', hp: 25 })
  crest(a, b, 0, [a])
  assert.equal(b.debuff.owner, a)
  assert.ok(b.ccUntil > 0)
  strike(b, a, 0.5)
  assert.equal(b.mark, a)
  strike(a, b, 0.75)
  const ready = a.ready.get(b)
  assert.ok(ready > 1)
  upkeep(b, 1, 0.125)
  assert.equal(b.debuff.owner, undefined)
  strike(a, b, 2)
  assert.equal(a.ready.get(b), ready)
})

test('Crush only triggers on a landed stun and Brace shortens its duration', () => {
  const a = actor('steel', { eternal: 'vermis', minors: ['crush', 'breach'] })
  const b = actor('grux', { eternal: 'vermis', minors: ['brace', 'melting-point'] })
  const c = actor('grux')
  cast(a, b, spell(a, 'ultimate'), 0, () => 0.9, 0.4, [a], 0)
  upkeep(a, 1, 0.125)
  assert.equal(b.ccUntil, 0)
  assert.equal(a.ready.has(b), false)
  cast(a, b, spell(a, 'ultimate'), 1, () => 0, 1, [a], 0, [b, c])
  upkeep(a, 2, 0.125)
  assert.ok(a.ready.get(b) > 2)
  assert.ok(b.ccUntil > 2 && b.ccUntil < c.ccUntil)
})

test('all heroes have a finite attack range in combat including the two disputed melee ranges', () => {
  for (const id of db.heroes.keys()) assert.ok(Number.isFinite(build(id).range), id)
  assert.equal(build('adele').range, 250)
  assert.equal(build('shinbi').range, 300)
})

test('Kinetic Waltz trades 10% damage for faster cooldown even on a miss and Heat decays out of combat', () => {
  const claws = () => actor('eden', { conditions: { melee: 1 } })
  const normal = claws()
  const a = actor('eden', { augment: 'kinetic-waltz', conditions: { melee: 1 } })
  fire(normal, actor('steel'), 'primary')
  fire(a, actor('steel'), 'primary')
  assert.ok(Math.abs(a.damage - 0.9 * normal.damage) < 0.001)
  assert.equal(a.waltzUntil, 1.5)
  const heat = a.heat
  upkeep(a, 3, 0.125)
  assert.equal(a.heat, heat)
  upkeep(a, 4, 0.125)
  assert.ok(a.heat < heat)
  // Outside spin range, only the aimed lightning could trigger Waltz.
  const distant = actor('steel')
  distant.x = (a.x ?? 0) + 600
  cast(a, distant, spell(a, 'primary'), 10, () => 1, 0, [a], 0)
  assert.equal(a.cd.primary, 10 + 0.7 * normal.cd.primary)
  assert.equal(a.waltzUntil, 1.5)
})

test('Wukong uses Body stance, stuns follow ability rank and multi-hit basic estimates grow with level', () => {
  const b = actor('steel')
  const a = actor('wukong')
  fire(a, b, 'primary')
  assert.ok(a.haste > 0)
  fire(a, b, 'secondary')
  assert.ok(a.damage > 0)
  assert.equal(spell(build('rampage', { ranks: { primary: 1 } }), 'primary').stun, 1.35)
  assert.equal(spell(build('rampage'), 'primary').stun, 1.55)
  const grux = actor('grux')
  fire(grux, b, 'primary')
  upkeep(grux, 0.375, 0.125)
  assert.equal(b.ccUntil, 1.375)
  for (const hero of ['twinblast', 'steel']) {
    assert.ok(basicHit(actor(hero), b) > basicHit(actor(hero, { level: 1 }), b))
  }
})

function assembledMatch() {
  const m = newMatch()
  m.players = [
    'wraith',
    'zinx',
    'gadget',
    'steel',
    'khaimera',
    'murdock',
    'dekker',
    'grux',
    'riktor',
    'gideon',
  ].map((hero) => ({ ...player(hero), level: 10 }))
  return m
}

test('lineup settings reject invalid plans, protect starters and retain assignments through a match link', async () => {
  const m = assembledMatch()
  const change = (key, value) => changeGroup(m, [0, 5], key, value)
  assert.equal(normalizeGroup({ seats: [5, 9, 10] }), undefined)
  assert.equal(normalizeGroup({ seats: [0, 1] }), undefined)
  assert.equal(normalizeGroup({ seats: '0,5' }), undefined)
  assert.deepEqual(
    normalizeGroup({
      seats: [-1, 2.1, 0, 0, '1', 5, 9, 11],
      edit: 8,
      plans: {
        0: { at: 5, target: 3, style: '__proto__' },
        5: { at: 1, target: 0, style: 'protect' },
        9: { at: 60, target: 10 },
      },
    }),
    { seats: [0, 5, 9], edit: 0, plans: { 5: { at: 1, style: 'protect', target: 0 } } },
  )
  for (const [key, value] of [
    ['at', 1],
    ['at', -1],
    ['at', 0.5],
    ['toggle', 0],
    ['toggle', 12],
    ['edit', 1],
    ['style', 'constructor'],
    ['target', 0],
    ['target', 8],
    ['preset', 'unknown'],
    ['danger', 0],
  ])
    assert.equal(change(key, value), false, key)
  assert.equal(m.fight.group, undefined)
  m.players[5] = player()
  assert.equal(change('preset', 'known'), true)
  assert.equal(m.fight.group.seats.length, 9)
  change('preset', 'all')
  assert.deepEqual(m.fight.group.seats, seats)
  change('preset', 'auto')
  assert.equal(m.fight.group, undefined)
  m.players.fill(player(), 5)
  change('preset', 'known')
  assert.deepEqual(m.fight.group.seats, [0, 1, 2, 3, 4, 5])
  change('preset', 'auto')
  change('toggle', '1')
  change('style', 'protect')
  change('toggle', '7')
  change('target', '0')
  change('at', '6')
  change('edit', '1')
  change('at', '2')
  assert.equal(canDelay(m.fight.group, 0), false)
  const copy = await decodeMatch(db, await encodeMatch(m))
  assert.deepEqual(copy.fight.group, {
    seats: [0, 1, 5, 7],
    edit: 1,
    plans: { 1: { at: 2, style: 'protect' }, 7: { target: 0, at: 6 } },
  })
  change('toggle', 0)
  assert.equal(m.fight.group.plans[1].at, undefined)
  change('edit', 7)
  change('target', 'auto')
  change('at', 0)
  assert.equal(m.fight.group.plans[7], undefined)
  change('preset', 'auto')
  assert.deepEqual(duelSeats(m), [0, 5])
})

test('all 25 fight sizes use only the selected seats without affecting the full 5v5', () => {
  const m = assembledMatch()
  m.fight.seconds = 5
  const baseline = simulate(db, m, 2).team
  for (let us = 1; us <= 5; us++)
    for (let them = 1; them <= 5; them++) {
      const chosen = seats.filter((i) => (i < 5 ? i >= 5 - us : i >= 10 - them))
      m.fight.group = normalizeGroup({ seats: chosen })
      const { team, duel: result } = simulate(db, m, 2)
      assert.deepEqual(team, baseline)
      assert.deepEqual(
        result.fighters.map((f) => f.seat),
        chosen,
      )
      assert.ok(result.win >= 0 && result.win <= 100)
      for (const f of result.fighters) {
        assert.equal(f.joined, 1)
        assert.ok(f.target === -1 || (chosen.includes(f.target) && f.target < 5 !== f.seat < 5))
        assert.ok(f.longest <= f.disabled && f.disabled + f.interrupted <= 5)
      }
      if (us === 5 && them === 5) assert.equal(result.win, team.win)
    }
})

test('a late gank respects targets and cannot join after the time limit', (t) => {
  const m = assembledMatch()
  m.fight.seconds = 5
  const plan = { at: 1, target: 0, style: 'pressure' }
  m.fight.group = normalizeGroup({ seats: [0, 1, 5, 6, 7], plans: { 7: plan, 1: { style: 'protect' } } })
  const result = simulate(db, m, 4)
  const gank = result.duel.fighters.at(-1)
  assert.equal(gank.target, 0)
  assert.equal(gank.joined, 1)
  assert.ok(gank.damage > 0)
  assert.equal(result.duel.theirs.arrivals, 1)
  assert.equal(result.team.theirs.arrivals, 0)
  assert.ok(result.duel.ours.disabled > 0)
  m.fight.group.plans[7].at = 5
  const bench = simulate(db, m, 4)
  assert.deepEqual(bench.team, result.team)
  assert.deepEqual(bench.duel.fighters.at(-1), {
    seat: 7,
    joined: 0,
    survived: 0,
    damage: 0,
    healing: 0,
    aid: [],
    towerShots: 0,
    towerDamage: 0,
    replicaShots: 0,
    target: -1,
    disabled: 0,
    interrupted: 0,
    longest: 0,
  })

  m.players[5].hp = 1
  m.fight.seconds = 20
  m.fight.group = normalizeGroup({ seats: [0, 1, 2, 5, 7], plans: { 7: { at: 10 } } })
  const { duel, trials } = simulate(db, m, 4)
  const reinforcement = duel.fighters.at(-1)
  assert.equal(duel.theirs.arrivals, reinforcement.joined)
  t.diagnostic(
    `Late gank · Murdock at 1% HP · Grux joined ${reinforcement.joined * trials}/${trials} times · Wraith side ${duel.points}/${trials} points`,
  )
})

test('elimination ends the fight before either side can receive late reinforcements', () => {
  // Both starters are one basic attack from defeat. Either can act first.
  const starter = build('murdock', { level: 1, hp: 1 })
  starter.spells = []
  const reserve = build('murdock', { level: 1 })
  const profiles = [starter, reserve]
  profiles[5] = starter
  profiles[6] = reserve
  const group = { seats: [0, 1, 5, 6], plans: { 1: { at: 10 }, 6: { at: 10 } } }
  const side = { aim: 100, blink: 'off' }
  const settings = fightSettings({ seconds: 20, sides: [side, side] })
  for (const reverse of [false, true]) {
    const { elimination, fighters, ours, theirs } = skirmish(profiles, settings, 483, group, { reverse })
    assert.ok(elimination)
    assert.equal(ours.alive + theirs.alive, 1)
    assert.deepEqual(
      fighters.filter((f) => f.joined).map((f) => f.seat),
      [0, 5],
    )
    assert.equal(ours.arrivals + theirs.arrivals, 0)
  }
})

test('a separate aid preference affects only the selected fight and uses mean amounts per teammate', () => {
  const m = assembledMatch()
  const plans = { 1: { aid: 0, target: 5, style: 'pressure' }, 3: { at: 5 } }
  m.fight.seconds = 5
  m.fight.group = { seats: [0, 1, 2, 3, 5], plans }
  m.players[0].hp = 60
  m.players[2].hp = 25
  m.players[1].crest = 'sanctification'
  m.players[1].hp = 70
  const { duel: selected, team } = simulate(db, m, 8)
  const giver = selected.fighters[1]
  assert.equal(giver.target, 5)
  assert.deepEqual(
    giver.aid.map((link) => link.seat),
    [0, 2],
  )
  assert.ok(giver.aid[0].healing > 0)
  assert.equal(giver.aid[1].healing, 0)
  const shield = 150 + 0.08 * profileFor(db, m.players[1]).stats.health
  for (const link of giver.aid) {
    // Sanctification only reaches allies within the radius in each trial.
    const reached = (link.shielding * 8) / shield
    assert.ok(reached > 0 && reached <= 8 && Math.abs(reached - Math.round(reached)) < 1e-8)
  }
  assert.ok(selected.fighters.every((f) => f.seat === 1 || f.aid.length === 0))
  delete plans[1].aid
  const auto = simulate(db, m, 8)
  assert.deepEqual(auto.team, team)
  assert.equal(auto.duel.fighters[1].aid[0].healing, 0)
})

test('jump pads are one-use retreats below 40% health', () => {
  const settings = fightSettings({ terrain: 'pads', seconds: 5, sides: [{ blink: 'off' }] })
  const retreat = skirmish([build('steel', { hp: 35 }), build('murdock')], settings, 483)
  assert.equal(retreat.ours.pads, 1)
  assert.equal(retreat.ours.blinks, 0)
  assert.equal(skirmish(duel, { ...settings, terrain: 'open' }, 483).ours.pads, 0)
})

test('retargeting refreshes the selected fight and reuses only an unchanged 5v5 baseline', () => {
  const m = assembledMatch()
  const run = createSimulator(db, 3)
  m.fight.group = normalizeGroup({ seats: [0, 1, 5, 6], plans: { 0: { target: 5 } } })
  const initial = run(m)
  assert.deepEqual(initial, simulate(db, m, 3))
  m.fight.group.plans[0].target = 6
  m.fight.group.plans[1] = { aid: 0 }
  const changed = run(m)
  assert.equal(changed.team, initial.team)
  assert.notDeepEqual(initial.duel, changed.duel)
  assert.deepEqual(changed, simulate(db, m, 3))
  let previous = changed.team
  for (const update of [
    () => {
      m.players[0].items[0] = 'vanquisher'
    },
    () => {
      m.fight.seconds = 5
    },
    () => {
      m.fight.sides[1].aim = 40
    },
    () => {
      m.fight.objectives = { prime: 'us' }
    },
    () => {
      m.role = 'Support'
    },
  ]) {
    update()
    const result = run(m)
    assert.notEqual(result.team, previous)
    assert.deepEqual(result, simulate(db, m, 3))
    previous = result.team
  }
})

test('every augment can replay the same team fight without leaking stacks or mutating the lineup', () => {
  const settings = fightSettings({ seconds: 8 })
  const group = { seats: [0, 1, 5, 6], plans: {} }
  const profiles = []
  profiles[1] = build('dekker', { augment: 'nothin-but-net' })
  profiles[5] = build('boris', { augment: 'savage-shred' })
  profiles[6] = build('howitzer', { augment: 'sniper-shells' })
  for (const [hero, entries] of Object.entries(db.augments)) {
    for (const { id } of entries) {
      profiles[0] = build(hero, { augment: id, items: ['ashbringer', 'imperator'] })
      const before = profiles.map((profile) => JSON.stringify([profile.p, profile.stats]))
      const first = skirmish(profiles, settings, 344, group)
      for (const side of [first.ours, first.theirs])
        assert.ok(Object.values(side).every(Number.isFinite), id)
      for (const actor of first.fighters) {
        assert.ok(actor.joined, id)
        assert.ok([actor.damage, actor.healing, actor.disabled].every((n) => Number.isFinite(n) && n >= 0), id)
      }
      assert.deepEqual(skirmish(profiles, settings, 344, group), first, id)
      assert.deepEqual(profiles.map((profile) => JSON.stringify([profile.p, profile.stats])), before, id)
    }
  }
})
