import assert from 'node:assert/strict'
import test from 'node:test'
import { profileFor } from '../fight-profile.js'
import { itemGoal } from '../item-goals.js'
import { newMatch, player } from '../match.js'
import { close, db } from '../qa/fight-fixture.js'
import { supportValue } from '../support-goal.js'

const profile = (hero, options) => profileFor(db, { ...player(hero), level: 18, role: 'Support', ...options })
const aid = (hero, options, targets = [], seconds = 20) =>
  supportValue(db, profile(hero, options), targets, seconds)

test('Muriel contributes both shields, healing and Reversal mitigation. Blight only reduces the heal', () => {
  const protectedHp = 2 * 245 + 680 + 0.2 * 100 * 2.5
  const healing = 160 * (1.1 + 0.004 * 18)
  const base = aid('muriel')
  close(base, (healing + protectedHp) / 20)
  close(aid('muriel', { augment: 'sacrosanct' }), base + healing / 20)
  const foes = [profile('kira', { items: ['tainted-rounds'] }), profile('steel', { items: ['horned-plate'] })]
  close(aid('muriel', {}, foes), (healing * 0.55 + protectedHp) / 20)
  for (const id of ['timewarp', 'crystal-tear', 'divine-wreath', 'devotion'])
    assert.ok(aid('muriel', { items: [id] }) > base, id)
})

test('Healing reduction needs the right damage type or a trained trigger', () => {
  const withFoe = (id, options) => aid('narbash', {}, [profile(id, options)])
  const base = aid('narbash')
  const augment = 'tainted-oath'
  close(withFoe('greystone', { level: 1, augment }), base)
  close(withFoe('greystone', { augment }), 0.5 * base)
  close(withFoe('kira', { items: ['tainted-scepter'] }), base)
  close(withFoe('kira', { items: ['serrated-blade'] }), 0.65 * base)
  const minors = ['festering-wounds']
  close(withFoe('drongo', { minors }), base)
  close(withFoe('steel', { minors }), 0.55 * base)
  close(aid('steel', { items: ['enras-blessing'] }, [profile('drongo')]), 0)
})

test('Support Adele can protect a teammate without triggering healing passives via Iron Rose', () => {
  const augment = 'court-of-roses'
  close(aid('adele'), 0)
  close(aid('adele', { augment }), (0.2 * 100 * 5) / 13)
  close(aid('adele', { augment, items: ['everbloom'] }), aid('adele', { augment }))
  const match = newMatch()
  match.view = 'In game'
  match.role = 'Support'
  match.players[0] = { ...player('adele'), level: 18, augment }
  match.players[5] = { ...player('muriel'), level: 18, role: 'Support' }
  const saved = structuredClone(match)
  const goal = itemGoal(db, match, 0, 'support')
  const xenia = goal.evaluate(0, db.items.get('xenia'))
  close(xenia.gain, aid('adele', { augment, items: ['xenia'] }) - aid('adele', { augment }))
  assert.match(xenia.label, /^\+.* aid\/s$/)
  assert.match(xenia.context, /Nearby ally/)
  close(goal.evaluate(0, db.items.get('manta-scythe')).gain, 0)
  assert.deepEqual(match, saved)
})

test('Self-only shields and dormant procs cannot earn ally aid. Gear can enable another item', () => {
  const gear = (...items) => aid('steel', { items })
  close(gear(), 0)
  close(gear('lunaria', 'crystal-tear', 'devotion'), 0)
  close(gear('xenia'), (2 * (50 + 0.1 * 200 + 5 * 18)) / 20)
  assert.ok(gear('xenia', 'lunaria') > gear('xenia'))
  assert.ok(gear('xenia', 'devotion') > gear('xenia'))
  close(gear('enras-blessing'), 0)
  const wearer = profile('steel', { items: ['enras-blessing'] })
  const shield = 50 + 0.3 * 40 + 0.08 * wearer.stats.health
  close(supportValue(db, wearer, [profile('steel')], 20), (2 * shield) / 20)
  close(aid('steel', { items: ['lifecore'] }, [], 5), 0)
  close(gear('lifecore'), (2 * (100 + 0.4 * 85)) / 20)
  close(gear('void-conduit'), 6)
  close(gear('vanguardian'), (100 * 15) / 185)
})

test('Team crests protect an ally on cooldown, personal crests do not', () => {
  close(aid('kira', { crest: 'liberator' }), 0)
  close(aid('kira', { crest: 'tranquility' }), (150 + 2 * 10) / 20)
  close(aid('kira', { crest: 'tranquility' }, [], 41), (2 * 150 + 3 * 10) / 41)
  assert.ok(aid('kira', { crest: 'sanctification' }) > 0)
})

test('Ally-only rows, linked healing and hero augments change the score', () => {
  close(aid('narbash', { augment: 'war-anthem' }), aid('narbash') / 2)
  close(aid('maco'), 35)
  for (const [id, augment] of [
    ['maco', 'shatterbloom'],
    ['zinx', 'heal-matrix'],
    ['phase', 'kindred-surge'],
    ['dekker', 'polarity-strike'],
    ['drongo', 'smog-therapy'],
    ['the-fey', 'verdant-embrace'],
    ['renna', 'communion'],
  ])
    assert.ok(aid(id, { augment }) > aid(id), id)
})

test('Support scoring is finite across heroes and preserves the trained profile', () => {
  const targets = [profile('steel'), profile('kira')]
  for (const hero of db.heroes.keys()) {
    for (const level of [1, 18]) {
      const actor = profile(hero, {
        level,
        crest: 'sanctification',
        items: ['xenia', 'crystal-tear', 'lunaria'],
      })
      const before = structuredClone(actor)
      const score = supportValue(db, actor, targets, 20)
      assert.ok(Number.isFinite(score) && score > 0, hero)
      assert.deepEqual(actor, before)
    }
  }
})
