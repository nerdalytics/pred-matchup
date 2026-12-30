import assert from 'node:assert/strict'
import test from 'node:test'
import { profileFor } from '../fight-profile.js'
import { skirmish } from '../fight.js'
import { fightSettings, player } from '../match-rules.js'
import { db } from '../qa/fight-fixture.js'

// Keep the full movement, targeting, cast selection and mana checks. Both
// targets can move and fire basics, but have no spells to interrupt the combo.
function skirmishAgainstTwo(hero, hp, mana) {
  const profile = (id, health) => profileFor(db, { ...player(id), level: 18, hp: health })
  const a = profile(hero, 100)
  if (mana) a.stats = { ...a.stats, mana, manaRegen: 0 }
  const b = profile('murdock', hp)
  const c = profile('twinblast', hp)
  b.spells = []
  c.spells = []
  const settings = fightSettings({ seconds: 5, sides: [{ aim: 100 }, { blink: 'off' }] })
  const group = { seats: [0, 5, 6], plans: {} }
  return skirmish([a, null, null, null, null, b, c], settings, 1, group)
}

test('Feng Mao spends a single ultimate cost to execute two separate targets in succession', () => {
  const { fighters, theirs } = skirmishAgainstTwo('feng-mao', 6, 100)
  assert.equal(theirs.alive, 0)
  assert.deepEqual(
    fighters[0].openingCasts.map((s) => s.slot),
    ['ultimate', 'ultimate'],
  )
  assert.ok(fighters[0].interactions.includes('Execution unlocked Earth Shatter'))
  const full = skirmishAgainstTwo('feng-mao', 100)
  assert.ok(!full.fighters[0].openingCasts.slice(0, 3).some((s) => s.slot === 'ultimate'))
})

test('Countess takes an enhanced Feast on a bleeding hero before casting Eventide', () => {
  const {
    fighters: [lead],
  } = skirmishAgainstTwo('countess', 100)
  assert.deepEqual(
    lead.openingCasts.map((s) => s.slot),
    ['primary', 'alternative', 'ultimate', 'secondary'],
  )
  assert.ok(lead.interactions.includes('Feast healed from Haemorrhage'))
})
