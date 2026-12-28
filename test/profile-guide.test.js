import assert from 'node:assert/strict'
import test from 'node:test'
import { buildContext, planningContext } from '../build-context.js'
import { newMatch, player } from '../match.js'
import { profileGuide, profileHint } from '../profile-guide.js'
import { db } from '../qa/fight-fixture.js'

test('inferred lanes, test heroes and confirmed augments produce consistent guidance', () => {
  const m = newMatch()
  m.view = 'In game'
  m.role = 'Jungle'
  const context = () => buildContext(db, m, 8)
  const guide = () => profileGuide(db, context())
  assert.equal(guide(), undefined)
  assert.equal(profileHint(guide(), 'frontline'), '')
  const p = { ...player('adele'), augment: 'court-of-roses', planned: { augment: 'court-of-roses' } }
  m.players[8] = p
  assert.equal(guide().subject, 'Adele · Support')
  assert.equal(p.role, '')
  assert.equal(guide().ratings.support.fit, 'neutral')
  assert.deepEqual(guide(), profileGuide(db, planningContext(db, m, 8)))
  delete p.planned
  assert.equal(guide().ratings.support.fit, 'good')
  assert.match(profileHint(guide(), 'support'), /Good fit.*Court of Roses/)
  p.role = 'Offlane'
  assert.equal(guide().subject, 'Adele · Offlane')
  m.view = 'Heroes'
  m.trial = player('murdock')
  const testHero = profileGuide(db, buildContext(db, m, 'trial'))
  assert.equal(testHero.subject, 'Murdock · Carry')
  assert.match(profileHint(testHero, 'fit'), /Good fits.*Overpower enemy.*Anti-tank/)
  assert.match(profileHint(testHero, 'frontline'), /Poor fit.*defensive scaling/)
  assert.equal(profileHint({ ratings: {} }, 'fit'), '')
})
