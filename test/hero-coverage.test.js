import { augmentCoverage, timedAugments } from '../fight-scope.js'
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { heroCoverage } from '../hero-coverage.js'
import { db } from '../qa/fight-fixture.js'

test('all catalog heroes have an individual simulation scope and limitation', () => {
  const ids = [...db.heroes.keys()].sort()
  assert.equal(ids.length, 57)
  assert.deepEqual(Object.keys(heroCoverage).sort(), ids)
  const unique = new Set()
  for (const [id, { status, note }] of Object.entries(heroCoverage)) {
    assert.equal(status, 'partial', id)
    assert.ok(note.length > 40, id)
    assert.ok(!unique.has(note), id)
    unique.add(note)
  }
})

test('each augment has a fight rule, a build calculation or a documented omission', () => {
  const entries = Object.values(db.augments).flat()
  const counts = {}
  const notes = new Set()
  for (const entry of entries) {
    const scope = augmentCoverage(entry)
    assert.ok(scope?.note, entry.id)
    if (scope.status === 'partial') notes.add(scope.note)
    counts[scope.status] = (counts[scope.status] ?? 0) + 1
  }
  assert.deepEqual(counts, { partial: 134, stats: 29, unmodeled: 8 })
  assert.equal(notes.size, timedAugments.size)
  for (const id of timedAugments)
    assert.ok(
      entries.some((x) => x.id === id),
      id,
    )
})

test('the coverage panel describes triggered effects even when their values come from the build', () => {
  for (const [hero, id, note] of [
    ['argus', 'arcane-engine', /0\.15s/],
    ['boris', 'bolster-bearicade', /canisters/],
    ['boris', 'savage-shred', /35%/],
    ['countess', 'blood-well', /18 charges/],
    ['crunch', 'combo-crunch', /7\.5%/],
    ['dekker', 'nothin-but-net', /explosion/],
    ['feng-mao', 'imperial-duelist', /3s/],
    ['grim-exe', 'system-restore', /Energy Shield/],
    ['howitzer', 'sniper-shells', /omnivamp/],
    ['serath', 'vital-resonance', /170%/],
    ['serath', 'wrath-unleashed', /0\.75%/],
    ['murdock', 'sting-operation', /four traps/],
    ['drongo', 'smog-therapy', /cloud/],
    ['faith', 'libellus', /tome/],
    ['gideon', 'event-horizon', /center/],
    ['iggy-scorch', 'badlands-belch', /blast/],
    ['kwang', 'slayer-of-the-heavens', /0\.625/],
    ['lt-belica', 'pulsefire-rounds', /36%/],
    ['maco', 'ferocious-flight', /1\.5s/],
    ['maco', 'shatterbloom', /0\.25s/],
    ['the-fey', 'verdant-embrace', /explosion/],
    ['wukong', 'prosperous-path', /Spirit kill/],
    ['zarus', 'flow-state', /Evade/],
    ['zarus', 'master-of-spears', /thrust/],
  ]) {
    const scope = augmentCoverage(db.augments[hero].find((entry) => entry.id === id))
    assert.equal(scope.status, 'partial', id)
    assert.match(scope.note, note, id)
  }
  const terra = augmentCoverage(db.augments.terra.find((entry) => entry.id === 'axe-retrieval'))
  assert.equal(terra.status, 'stats')
  assert.match(terra.note, /pickup/)
  assert.equal(terra.sourceGap, true)
  assert.equal(heroCoverage['the-fey'].sourceGap, true)
})
