import test from 'node:test'
import assert from 'node:assert/strict'
import { crestResults, crestSearch } from '../crests.js'
import paths from '../data/crest-paths.json' with { type: 'json' }
import items from '../data/items.json' with { type: 'json' }
import modifiers from '../data/modifiers.json' with { type: 'json' }

const crests = items.filter((i) => i.tier === 'crest')
const db = { items: new Map(crests.map((i) => [i.id, i])), modifiers, crestPaths: paths }
const rows = crests.map((entry) => ({
  entry,
  preview: `<span>Compare ${entry.id}</span>`,
  content: `<button data-value="${entry.id}">${entry.name}</button>`,
}))
const ids = (html) => [...html.matchAll(/data-value="([^"]+)"/g)].map((m) => m[1])
const groups = (html) => [...html.matchAll(/data-crest-path="([^"]+)"/g)].map((m) => m[1])

test('each crest appears in exactly one path with two quest stages and four final choices', () => {
  const all = paths.flatMap((p) => [p.start, p.middle, ...p.finals])
  assert.deepEqual(all.sort(), [...db.items.keys()].sort())
  for (const path of paths) {
    assert.equal(path.finals.length, 4)
    assert.ok(path.amount > 0 && ['health', 'mana', 'gold'].includes(path.resource))
    assert.ok(path.quest.length > 0)
    for (const stage of [path.start, path.middle]) {
      assert.match(modifiers[stage][0].text, new RegExp(`\\b${path.amount}\\b`))
    }
  }
  assert.equal(paths.find((p) => p.start === 'guardian-crest').middle, 'warden-crest')
  assert.equal(paths.find((p) => p.start === 'consort-crest').middle, 'keeper-crest')
  assert.ok(paths.find((p) => p.middle === 'goliath-crest').finals.includes('gamma-gloop'))
})

test('the equipped path opens first, keeps its order and permits direct late scoreboard entry', () => {
  const output = crestResults(db, { crest: 'sharpshooter-crest' }, rows, { order: 'za' }, '')
  assert.deepEqual(ids(output).slice(0, 6), [
    'marksman-crest',
    'sharpshooter-crest',
    'pacifier',
    'liberator',
    'eviscerator',
    'exodus',
  ])
  assert.deepEqual(ids(output).sort(), [...db.items.keys()].sort())
  assert.match(output, /data-crest-path="marksman-crest" open/)
  assert.match(output, /data-value="sharpshooter-crest"\s+aria-current="true"/)
  assert.match(output, /Restore 150 health per stage/)
  assert.match(output, /Compare liberator/)
  assert.match(output, /Earn 150 gold per stage/)
  const all = groups(crestResults(db, {}, rows, {}, ''))
  assert.deepEqual(all, [...all].sort())
  assert.deepEqual(groups(output).slice(1), all.filter((id) => id !== 'marksman-crest').reverse())
})

test('family names reveal all upgrades, while final names and stat filters stay specific', () => {
  const family = rows.filter(({ entry }) => crestSearch(db, entry).includes('Marksman Crest'))
  const path = crestResults(db, {}, family, {}, 'marksman')
  assert.equal(ids(path).length, 6)
  assert.match(path, /data-crest-path="marksman-crest" open/)
  const dart = rows.filter((r) => r.entry.id === 'abyssal-dart')
  const one = crestResults(db, {}, dart, {}, 'dart')
  assert.deepEqual(ids(one), ['abyssal-dart'])
  assert.match(one, /Rogue → Assassin/)
  assert.doesNotMatch(one, /class="crest-pair"/)
  const matching = rows.filter((r) => ['titan-crest', 'guardian-crest'].includes(r.entry.id))
  const partial = crestResults({ ...db, modifiers: {} }, {}, matching, {}, 'crest')
  assert.deepEqual(ids(partial), ['guardian-crest', 'titan-crest'])
  assert.doesNotMatch(partial, /class="crest-finals"/)
  assert.match(partial, /Trade near an ally/)
  assert.match(crestResults(db, {}, [], {}, ''), /No matching crests/)
})

test('crests without evolution records stay selectable', () => {
  const pending = { ...db, crestPaths: [] }
  assert.equal(crestSearch(pending, rows[0].entry), '')
  assert.deepEqual(
    ids(crestResults(pending, {}, rows, {}, '')),
    rows.map((row) => row.entry.id),
  )
})
