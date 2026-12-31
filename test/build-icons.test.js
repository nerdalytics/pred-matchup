import assert from 'node:assert/strict'
import test from 'node:test'
import { parseFragment } from 'parse5'
import { buildIcon, buildIconIndex, buildPicks } from '../build-icons.js'
import { db } from '../qa/fight-fixture.js'

function attributes(html) {
  const {
    childNodes: [button],
  } = parseFragment(html)
  assert.equal(button.tagName, 'button')
  const attrs = Object.fromEntries(button.attrs.map(({ name, value }) => [name, value]))
  assert.equal(attrs.type, 'button')
  assert.equal(attrs['aria-haspopup'], 'dialog')
  assert.equal(attrs['data-do'], undefined)
  return attrs
}

test('every equipment and hero tile resolves to its exact catalog description', () => {
  const index = buildIconIndex(db)
  for (const entry of [...db.items.values(), ...db.heroes.values(), ...db.eternals.values()]) {
    const kind = entry.tier ? (entry.tier === 'crest' ? 'crest' : 'item') : entry.roles ? 'hero' : 'eternal'
    const attrs = attributes(buildIcon(entry, kind))
    const row = index.get(attrs['data-build-icon'])
    assert.equal(row.kind, kind)
    assert.equal(row.entry.id, entry.id)
    assert.equal(attrs['aria-label'], row.entry.name)
    if (kind === 'eternal') assert.equal(row.description, db.blessings.eternals[entry.id].text)
  }
  const proposed = attributes(buildIcon(db.items.get('manta-scythe'), 'item', { proposed: true }))
  assert.equal(proposed['aria-label'], 'Proposed Manta Scythe')
  assert.match(proposed['aria-description'], /stack/i)
  assert.ok(Object.hasOwn(proposed, 'data-planned'))
})

test('blessing rows and augment owners remain distinct even if a future patch reuses a perk ID', () => {
  const player = {
    hero: 'wraith',
    eternal: 'vesh',
    minors: ['shared', 'shared'],
    augment: 'shared',
    crest: 'witchstalker',
  }
  const fixture = structuredClone(db)
  for (const id of ['wraith', 'kira']) fixture.augments[id][0].id = 'shared'
  for (const id of ['vesh', 'krix'])
    for (const row of fixture.blessings.eternals[id].minor) row[0].id = 'shared'
  const index = buildIconIndex(fixture)
  for (const [key, entry] of Object.entries(buildPicks(fixture, player))) {
    const attrs = attributes(buildIcon(entry, key, { player }))
    const row = index.get(attrs['data-build-icon'])
    assert.equal(row.entry.name, entry.name)
    if (key === 'augment') assert.equal(row.owner.id, player.hero)
    if (key === 'first' || key === 'second') {
      assert.equal(row.owner.id, player.eternal)
      assert.equal(row.blessingRow, key === 'first' ? 1 : 2)
    }
  }
})
