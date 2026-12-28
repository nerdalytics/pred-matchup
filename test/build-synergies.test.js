import assert from 'node:assert/strict'
import test from 'node:test'
import { isCandidate } from '../advice.js'
import { synergyPairs } from '../build-synergies.js'
import { player } from '../match.js'
import { db } from '../qa/fight-fixture.js'

const find = (pairs, a, b) => pairs.find(({ items }) => items.includes(a) && items.includes(b))

test('short trained cooldowns bring the cast and on-hit loop into consideration', () => {
  const kira = player('kira')
  const loop = (p) => find(synergyPairs(db, p), 'ashbringer', 'solaris')
  const fast = synergyPairs(db, kira)
  const pair = find(fast, 'ashbringer', 'solaris')
  assert.ok(fast.slice(0, 6).includes(pair))
  assert.match(pair.reason, /Ashbringer.*Mercy.*Solaris/)
  assert.ok(pair.score > loop({ ...kira, ranks: { alternative: 1 } }).score)
  assert.ok(loop({ ...kira, augment: 'bringer-of-mercy' }).score > pair.score)
  assert.doesNotMatch(loop({ ...kira, ranks: { alternative: 0 } }).reason, /Mercy/)
  assert.match(loop(player('wraith')).reason, /Knock, Knock!/)
  assert.deepEqual(synergyPairs(db, player()), [])
})

test('an interaction remains discoverable with one or both purchases already recorded', () => {
  const p = player('kira')
  p.items[3] = 'ashbringer'
  const start = structuredClone(p)
  assert.ok(find(synergyPairs(db, p), 'ashbringer', 'solaris'))
  assert.deepEqual(p, start)
  p.items[1] = 'solaris'
  const full = synergyPairs(db, p)
  assert.ok(find(full, 'ashbringer', 'solaris'))
  assert.deepEqual(full, synergyPairs(db, p))
  assert.ok(find(full, 'scattershot', 'sky-splitter'))
  assert.ok(find(full, 'imperator', 'solaris'))
  assert.equal(find(full, 'scattershot', 'ashbringer'), undefined)
  assert.equal(find(full, 'scattershot', 'solaris'), undefined)
})

test('different kits surface armor shred, burn, healing and shield interactions', () => {
  const shortlist = (hero) => synergyPairs(db, player(hero)).slice(0, 6)
  assert.ok(find(shortlist('gadget'), 'magnify', 'megacosm'))
  assert.ok(find(shortlist('aurora'), 'transference', 'forticus'))
  assert.ok(find(shortlist('muriel'), 'lunaria', 'lifecore'))
  assert.ok(find(shortlist('khaimera'), 'void-helm', 'mutilator'))
  const kira = synergyPairs(db, player('kira'))
  assert.equal(find(kira, 'lunaria', 'lifecore'), undefined)
  assert.match(find(kira, 'mindrazor', 'solaris').reason, /mana.*physical power/)
})

test('each hero gets distinct, legal item pairs ordered by search priority', () => {
  for (const hero of db.heroes.keys()) {
    const p = player(hero)
    const pairs = synergyPairs(db, p)
    assert.ok(pairs.length >= 6, hero)
    const seen = new Set()
    let last = Infinity
    for (const { items, score, reason } of pairs) {
      const [a, b] = items
      const key = items.toSorted().join('+')
      assert.equal(seen.has(key), false, key)
      seen.add(key)
      assert.ok(isCandidate(db, p, db.items.get(a)), a)
      assert.ok(isCandidate(db, { ...p, items: [a] }, db.items.get(b)), b)
      assert.ok(score > 0 && score <= last && Number.isFinite(score))
      assert.doesNotMatch(reason, /undefined|NaN/)
      last = score
    }
  }
})
