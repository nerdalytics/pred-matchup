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
  assert.deepEqual(counts, { partial: 108, stats: 55, unmodeled: 8 })
  assert.equal(notes.size, timedAugments.size)
  for (const id of timedAugments)
    assert.ok(
      entries.some((x) => x.id === id),
      id,
    )
})
