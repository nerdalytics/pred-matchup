import assert from 'node:assert/strict'
import test from 'node:test'
import { buildLabel } from '../ranking-labels.js'
import { buildTitle } from '../tournament-labels.js'

test('older results retain round and generation labels without retired trial tags', () => {
  assert.equal(buildTitle('Round 58 · G4 · Purchase timing'), 'Round 58 · G4')
  assert.equal(buildLabel('G5 · Purchase timing'), 'G5')
  assert.equal(buildTitle('Round 54 · G4 · Eternal'), 'Round 54 · G4 · Eternal')
  assert.doesNotMatch(buildTitle('<img> · Purchase timing'), /<img>/)
})
