import assert from 'node:assert/strict'
import test from 'node:test'
import { basic } from '../combat-effects.js'
import { evolutionFights, evolutionProfile, mixedPartner } from '../evolution-fights.js'
import { skirmish } from '../fight.js'
import { fightSettings, player } from '../match.js'
import { close, db, fighter, fire } from '../qa/fight-fixture.js'

const gadget = {
  ...player('gadget'),
  role: 'Midlane',
  crest: 'obelisk',
  items: ['orb-of-growth', 'azure-core', 'soulbinder', 'megacosm', 'prophecy', 'oblivion-crown'],
}
const murdock = {
  ...player('murdock'),
  role: 'Carry',
  items: ['manta-scythe', 'equinox', 'imperator', 'lightning-hawk', 'ruination', 'scattershot'],
}
const tank = {
  ...murdock,
  items: ['crystalline-cuirass', 'frostguard', 'raiment-of-renewal', 'stonewall', 'vainglory', 'void-helm'],
}
const muriel = {
  ...player('muriel'),
  role: 'Support',
  items: ['crystal-tear', 'devotion', 'lifecore', 'lunaria', 'oblivion-crown', 'timewarp'],
}
const groups = [
  [{ name: 'Hero fit', player: gadget }],
  [
    { name: 'Hero fit', player: murdock },
    { name: 'Survive burst · Tank', player: tank },
  ],
  [{ name: 'Hero fit', player: muriel }],
]

test('each checkpoint earns its own items, ranks, evolution, crest quest and permanent stacks', () => {
  const [early, mid, late, behind] = ['early', 'mid', 'late', 'behind'].map(
    (stage) => evolutionProfile(db, gadget, stage).p,
  )
  assert.deepEqual(early.items, ['orb-of-growth', 'alchemical-rod', '', '', '', ''])
  assert.equal(early.crest, 'warlock-crest')
  assert.equal(early.conditions.obeliskSouls, undefined)
  assert.equal(early.conditions.farseer, undefined)
  assert.ok(early.conditions.fontUnits > 0)
  assert.deepEqual(mid.items, ['orb-of-enlightenment', 'azure-core', 'soulbinder', '', '', ''])
  assert.equal(mid.crest, 'obelisk')
  assert.ok(mid.conditions.obeliskSouls > 0 && mid.conditions.obeliskSouls < late.conditions.obeliskSouls)
  assert.ok(early.conditions.fda < mid.conditions.fda && mid.conditions.fda < late.conditions.fda)
  assert.deepEqual(late.items, gadget.items.with(0, 'orb-of-enlightenment'))
  assert.deepEqual(behind.items, [...late.items.slice(0, 4), '', ''])
  assert.ok(behind.conditions.fda < late.conditions.fda)
  assert.deepEqual(
    [early, mid, late, behind].map((p) => p.level),
    [6, 12, 18, 15],
  )
  assert.deepEqual(
    [early, mid, late, behind].map((p) => p.ranks.ultimate),
    [1, 2, 3, 2],
  )
  const support = evolutionProfile(db, { ...murdock, role: 'Support' }, 'late').p
  assert.equal(support.conditions.mantaSiege, 0)
  assert.ok(evolutionProfile(db, murdock, 'late').p.conditions.mantaSiege > 0)
})

test('duel rankings pair initiative and change opponent gear, phase and duration before scoring', (t) => {
  const before = structuredClone(groups)
  const score = evolutionFights(db, groups, 20)
  const run = (goal) => score(gadget, 'murdock', goal, 5)
  const result = ({ score, ours, theirs }) => 0.7 * score + 0.15 * (1 + ours.health - theirs.health)
  const damage = ({ score, theirs }) => (score + 1 - theirs.health) / 2
  function pair(metric, rival, seconds, stage = 'late', minute = 30) {
    const profiles = [
      evolutionProfile(db, gadget, stage),
      evolutionProfile(db, rival, stage === 'behind' ? 'late' : stage),
    ]
    if (stage === 'late') assert.deepEqual(profiles[1].p.items, rival.items)
    const trial = (reverse) =>
      metric(skirmish(profiles, fightSettings({ seconds, minute }), 5, undefined, { reverse }))
    return (trial(false) + trial(true)) / 2
  }
  const late = pair(result, murdock, 20)
  close(run('overall'), late)
  assert.throws(() => run('opponent'), /winning build/)
  assert.throws(() => score(gadget, 'murdock', 'opponent', 5, gadget), /winning build/)
  close(score(gadget, 'murdock', 'opponent', 5, murdock), late)
  const againstWinner = score(gadget, 'murdock', 'opponent', 5, tank)
  close(againstWinner, pair(result, tank, 20))
  t.diagnostic(
    `Gadget counter score vs Murdock · Carry ${late.toFixed(3)} · Tank ${againstWinner.toFixed(3)}`,
  )
  close(run('burst'), pair(damage, murdock, 5))
  const antiTank = run('anti-tank')
  close(antiTank, pair(damage, tank, 20))
  const noTank = evolutionFights(db, [[groups[1][0]]], 20)
  assert.throws(() => noTank(gadget, 'murdock', 'anti-tank', 5), /Tank opponent build/)
  const againstCarry = pair(damage, murdock, 20)
  t.diagnostic(
    `Gadget anti-tank score vs Murdock · Carry ${againstCarry.toFixed(3)} · Tank ${antiTank.toFixed(3)}`,
  )
  close(run('comeback'), pair(result, murdock, 20, 'behind'))
  close(
    run('scaling'),
    (pair(result, murdock, 20, 'early', 8) + pair(result, murdock, 20, 'mid', 18) + late) / 3,
  )
  const health = evolutionProfile(db, gadget, 'late').stats.health
  const sustain = ({ score, ours }) => (2 * score + ours.health + Math.min(1, ours.healing / health)) / 4
  close(run('sustain'), pair(sustain, murdock, 30))
  close(evolutionFights(db, groups, 45)(gadget, 'murdock', 'sustain', 5), pair(sustain, murdock, 45))
  assert.deepEqual(groups, before)
})

test('absorption counts armor prevention and shields spent, excluding lost HP and unused shields', () => {
  function shot(armor, shield) {
    const a = fighter(0, 0, 'murdock')
    const b = fighter(1, 50, 'gadget')
    b.absorbed = 0
    b.stats.physicalArmor = armor
    b.shields.push({ amount: shield, until: 3 })
    basic(a, b, 0, () => 1)
    return { lost: a.damage, absorbed: b.absorbed }
  }
  const raw = shot(0, 0)
  assert.ok(raw.lost > 0)
  assert.equal(raw.absorbed, 0)
  assert.deepEqual(shot(100, 0), { lost: raw.lost / 2, absorbed: raw.lost / 2 })
  assert.deepEqual(shot(100, 1000), { lost: 0, absorbed: raw.lost })
})

test('magical armor mitigates Gideon’s primary against Terra, while physical armor does not', () => {
  function meteor(physicalArmor, magicalArmor) {
    const caster = fighter(0, 0, 'gideon')
    const target = fighter(5, 50, 'terra')
    target.absorbed = 0
    Object.assign(target.stats, { physicalArmor, magicalArmor })
    fire(caster, target, 'primary', 0)
    return { lost: caster.damage, absorbed: target.absorbed }
  }
  assert.deepEqual(meteor(100, 0), { lost: 290, absorbed: 0 })
  assert.deepEqual(meteor(0, 100), { lost: 145, absorbed: 145 })
})

test('Support rewards ally aid under focus in a 2v2', () => {
  const extra = { ...murdock, hero: 'kira' }
  const roster = [...groups, [{ name: 'Hero fit', player: extra }]]
  const score = evolutionFights(db, roster, 20)
  const profiles = []
  for (const [seat, p] of [
    [0, muriel],
    [1, murdock],
    [5, gadget],
    [6, extra],
  ])
    profiles[seat] = evolutionProfile(db, p, 'late')
  const settings = fightSettings({ seconds: 20, minute: 30 })
  function paired(plan, target, metric) {
    const team = { seats: [0, 1, 5, 6], plans: { 0: plan, 5: { target }, 6: { target } } }
    const trial = (reverse) => metric(skirmish(profiles, settings, 5, team, { reverse }))
    return (trial(false) + trial(true)) / 2
  }
  const aid = paired({ style: 'protect', aid: 1 }, 1, ({ score, fighters: [self, ally] }) => {
    const given = self.aid.find((row) => row.seat === 1)
    assert.ok(given?.shielding > 0)
    return (
      0.4 * score +
      0.2 * ally.survived +
      0.4 * Math.min(1, (given.healing + given.shielding) / profiles[1].stats.health)
    )
  })
  close(score(muriel, 'gadget', 'support', 5), aid)
})

test('Tank scores Terra offlane alone against the opponent, regardless of available teammates', () => {
  const terra = { ...tank, hero: 'terra', role: 'Offlane' }
  const profiles = [evolutionProfile(db, terra, 'late')]
  profiles[5] = evolutionProfile(db, murdock, 'late')
  const settings = fightSettings({ seconds: 20, minute: 30 })
  function duel(reverse) {
    const { score, ours, fighters } = skirmish(
      profiles,
      settings,
      5,
      { seats: [0, 5], plans: {} },
      { reverse },
    )
    assert.equal(fighters.length, 2)
    const self = fighters[0]
    assert.ok(self.absorbed > 0)
    return (
      0.4 * score +
      0.2 * self.survived +
      0.2 * ours.health +
      0.2 * Math.min(1, self.absorbed / profiles[0].base.health)
    )
  }
  const expected = (duel(false) + duel(true)) / 2
  for (const field of [groups, [groups[1]]])
    close(evolutionFights(db, field, 20)(terra, 'murdock', 'tank', 5), expected)
})

test('every rival gets a distinct complementary specialist in a repeatable mixed matchup', () => {
  for (const candidate of db.heroes.keys()) {
    for (const rival of db.heroes.values()) {
      if (candidate === rival.id) continue
      const id = mixedPartner(db, candidate, rival.id, 23)
      assert.equal(id, mixedPartner(db, candidate, rival.id, 23))
      assert.ok(id !== candidate && id !== rival.id)
      const partner = db.heroes.get(id)
      const physical = rival.tags.includes('physical')
      assert.equal(partner.build, physical ? 'mage' : 'marksman')
      assert.equal(partner.tags.includes('magical'), physical)
      assert.equal(partner.tags.includes('physical'), !physical)
    }
  }
})

test('mixed Tank reserves the complementary attacker before choosing an ally and focuses both on Terra', (t) => {
  const terra = { ...tank, hero: 'terra', role: 'Offlane' }
  const profiles = [evolutionProfile(db, terra, 'late'), evolutionProfile(db, muriel, 'late')]
  profiles[5] = evolutionProfile(db, gadget, 'late')
  profiles[6] = evolutionProfile(db, murdock, 'late')
  const settings = fightSettings({ seconds: 20, minute: 30 })
  const team = {
    seats: [0, 1, 5, 6],
    plans: { 0: { style: 'pressure' }, 5: { target: 0 }, 6: { target: 0 } },
  }
  function expected(reverse) {
    const { score, ours, fighters } = skirmish(profiles, settings, 5, team, { reverse })
    assert.deepEqual(
      fighters.map((fighter) => fighter.seat),
      team.seats,
    )
    assert.ok(fighters[2].targets[0] > 0 && fighters[3].targets[0] > 0)
    const self = fighters[0]
    assert.ok(self.absorbed > 0)
    return (
      0.4 * score +
      0.2 * self.survived +
      0.1 * ours.health +
      0.2 * Math.min(1, self.absorbed / profiles[0].base.health)
    )
  }
  const mixed = (expected(false) + expected(true)) / 2
  const score = evolutionFights(db, groups, 20)
  const reversed = evolutionFights(db, groups.toReversed(), 20)
  close(score(terra, 'gadget', 'tank-mixed', 5), mixed)
  close(reversed(terra, 'gadget', 'tank-mixed', 5), mixed)
  const solo = score(terra, 'gadget', 'tank', 5)
  close(reversed(terra, 'gadget', 'tank', 5), solo)
  t.diagnostic(`Terra tank score vs Gadget · Solo ${solo.toFixed(3)} · Mixed ${mixed.toFixed(3)}`)
})
