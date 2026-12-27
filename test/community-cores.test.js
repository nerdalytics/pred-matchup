import assert from 'node:assert/strict'
import test from 'node:test'
import { isCandidate } from '../advice.js'
import { cores, patch } from '../community-cores.js'
import archive from '../data/archive.json' with { type: 'json' }
import { player } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { readCores } from '../scripts/build-cores.mjs'

test('the snapshot contains legal three-item cores for each hero in the current patch family', () => {
  assert.equal(patch, archive[0].version.split('.').slice(0, 2).join('.'))
  assert.deepEqual(new Set(Object.keys(cores)), new Set(db.heroes.keys()))
  for (const [hero, rows] of Object.entries(cores)) {
    assert.ok(rows.length === 1 || rows.length === 2, hero)
    for (const row of rows) {
      const p = player(hero)
      assert.equal(row.items.length, 3)
      assert.ok(row.matches > 0 && Number.isInteger(row.matches))
      assert.ok(row.winRate >= 0 && row.winRate <= 100)
      for (const [i, id] of row.items.entries()) {
        assert.ok(isCandidate(db, p, db.items.get(id)), `${hero}: ${id}`)
        p.items[i] = id
      }
    }
    const [popular, other] = rows
    if (other) {
      assert.ok(other.matches >= 50 && other.matches <= popular.matches)
      assert.ok(other.winRate > popular.winRate)
      assert.notDeepEqual(other.items.toSorted(), popular.items.toSorted())
    }
  }
})

test('the importer distinguishes match volume from observed success and rejects ambiguous data', () => {
  const header = `<button>Current Version (${patch})</button>`
  const tab = (name, rate, count) =>
    `<button role="tab"><img alt="Solaris"><img alt="Ashbringer"><img alt="${name}"><span>${rate}%</span><span>${count} Matches</span></button>`
  const common = tab('Imperator', 54.4, '1,200')
  const other = tab('Terminus', 58.3, 50)
  const tiny = tab('Demolisher', 100, 3)
  const rows = readCores(header + tiny + other + common)
  assert.deepEqual(rows, [
    { items: ['solaris', 'ashbringer', 'imperator'], matches: 1200, winRate: 54.4 },
    { items: ['solaris', 'ashbringer', 'terminus'], matches: 50, winRate: 58.3 },
  ])
  assert.deepEqual(readCores(header + common + tiny), rows.slice(0, 1))
  assert.throws(() => readCores(common), /patch/)
  assert.throws(() => readCores(header), /No cores/)
  for (const bad of [
    tab('Missing', 50, 200),
    tab('Solaris', 50, 40),
    tab('Imperator', 101, 12),
    tab('Imperator', 90, 0),
  ])
    assert.throws(() => readCores(header + bad), /Invalid core/)
})
