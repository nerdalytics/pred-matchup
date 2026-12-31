import assert from 'node:assert/strict'
import test from 'node:test'
import { selectBuild } from '../build-selection.js'
import { progress } from '../loadout.js'
import { player, roles, simulationMatch } from '../match-rules.js'
import { db } from '../qa/fight-fixture.js'
import { loadouts } from '../tournament-loadouts.js'

test('only Support drafts include Consort and Guardian finals, regardless of the hero', () => {
  const finals = db.crestPaths.flatMap((path) => path.finals)
  const support = db.crestPaths
    .filter((path) => ['consort-crest', 'guardian-crest'].includes(path.start))
    .flatMap((path) => path.finals)
  assert.equal(support.length, 8)
  const pairs = [...db.eternals.keys()].reduce((sum, id) => {
    const [a, b] = db.blessings.eternals[id].minor
    return sum + a.length * b.length
  }, 0)
  for (const id of db.heroes.keys()) {
    const options = loadouts(db, id)
    const perCrest = pairs * db.augments[id].length
    assert.equal(options.length, (4 * 24 + 32) * perCrest)
    for (const index of [0, perCrest - 1, perCrest, options.length - 1]) {
      const p = options.at(index)
      assert.equal(p.hero, id)
      assert.equal(p.level, 18)
      assert.equal(p.hp, 100)
      assert.equal(p.targetHp, 100)
      assert.equal(p.potion, player(id).potion)
      assert.deepEqual(p.items, Array(6).fill(''))
      assert.equal(progress(db, p), 4)
      assert.equal(options.indexOf(p), index)
    }
  }
  const options = loadouts(db, 'murdock')
  const p = options.at(0)
  let index = 0
  const perCrest = pairs * db.augments.murdock.length
  for (const role of roles) {
    const fixed = loadouts(db, 'murdock', role)
    let offset = 0
    for (const crest of finals) {
      const variant = { ...p, role, crest }
      if (role !== 'Support' && support.includes(crest)) {
        assert.equal(options.indexOf(variant), -1)
        assert.equal(fixed.indexOf(variant), -1)
        continue
      }
      assert.equal(options.indexOf(variant), index)
      assert.deepEqual(options.at(index), variant)
      assert.equal(fixed.indexOf(variant), offset)
      assert.deepEqual(fixed.at(offset), variant)
      offset += perCrest
      index += perCrest
    }
    assert.equal(fixed.length, offset)
  }
  assert.equal(options.length, index)
  assert.equal(loadouts(db, 'murdock', 'unknown').length, 0)
})

test('a manually recorded Pygmy Dust stays on Carry while tournament drafts require Support', () => {
  const match = simulationMatch('Carry')
  match.players[0] = { ...player('murdock'), role: match.role, level: 18, crest: 'pygmy-dust' }
  const { player: p } = selectBuild(db, match, 0, 'fit')
  assert.equal(p.crest, 'pygmy-dust')
  const choices = loadouts(db, p.hero)
  assert.equal(choices.indexOf(p), -1)
  assert.ok(choices.indexOf({ ...p, role: 'Support' }) >= 0)
})

test('direct indexing matches an independent small enumeration with unequal minor groups', () => {
  const hero = 'akeron'
  const fixture = {
    ...db,
    crestPaths: [{ finals: ['epoch', 'obelisk'] }],
    eternals: new Map([
      ['sun', {}],
      ['moon', {}],
    ]),
    blessings: {
      eternals: {
        sun: { minor: [[{ id: 'a' }, { id: 'b' }], [{ id: 'c' }]] },
        moon: { minor: [[{ id: 'd' }], [{ id: 'e' }, { id: 'f' }, { id: 'g' }]] },
      },
    },
  }
  const options = loadouts(fixture, hero)
  const variants = [
    ['sun', 'a', 'c'],
    ['sun', 'b', 'c'],
    ['moon', 'd', 'e'],
    ['moon', 'd', 'f'],
    ['moon', 'd', 'g'],
  ]
  let index = 0
  for (const role of roles) {
    for (const crest of ['epoch', 'obelisk']) {
      for (const [eternal, first, second] of variants) {
        for (const { id: augment } of db.augments[hero]) {
          const expected = {
            ...player(hero),
            level: 18,
            role,
            crest,
            eternal,
            minors: [first, second],
            augment,
          }
          assert.deepEqual(options.at(index), expected)
          expected.items[0] = 'overlord'
          assert.equal(options.indexOf(expected), index++)
        }
      }
    }
  }
  assert.equal(options.length, index)
})

test('invalid choices cannot alias an index and results share no mutable player state', () => {
  const options = loadouts(db, 'kira')
  for (const n of [-1, 0.1, options.length, NaN, Infinity, '0']) assert.equal(options.at(n), undefined)
  const p = options.at(0)
  for (const change of [
    { hero: 'murdock' },
    { role: '' },
    { crest: 'marksman-crest' },
    { eternal: '' },
    { minors: p.minors.toReversed() },
    { minors: ['', ''] },
    { augment: 'death-from-above' },
  ])
    assert.equal(options.indexOf({ ...p, ...change }), -1)
  p.minors[0] = ''
  p.items[0] = 'malady'
  p.conditions.demise = 4
  const fresh = options.at(0)
  assert.equal(options.indexOf(fresh), 0)
  assert.equal(fresh.items[0], '')
  assert.deepEqual(fresh.conditions, {})
})

test('missing hero or missing minor groups have no legal combinations', () => {
  assert.equal(loadouts(db, 'constructor').length, 0)
  const fixture = { ...db, blessings: { eternals: { aion: { minor: [[{ id: 'first' }]] } } } }
  const options = loadouts(fixture, 'kira')
  assert.equal(options.length, 0)
  assert.equal(options.at(0), undefined)
  assert.equal(options.indexOf(player('kira')), -1)
})
