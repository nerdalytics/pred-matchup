import assert from 'node:assert/strict'
import test from 'node:test'
import { coverageDialog, coverageFor, coverageLabels, scalingGaps, timingGaps } from '../coverage-view.js'
import { db } from '../qa/fight-fixture.js'

test('simulation coverage lists each catalog entry with its owner and review', () => {
  const html = coverageDialog(db)
  const rows = Array.from(
    html.matchAll(
      /<li data-coverage-row data-type="(\w+)" data-status="(\w+)"(?: data-source-gap)?>([\s\S]*?)<\/li>/g,
    ),
  )
  const counts = {}
  for (const [, type, status, body] of rows) {
    counts[type] = (counts[type] ?? 0) + 1
    assert.notEqual(status, 'unreviewed')
    assert.ok(body.includes(`class="art ${type}"`))
    assert.match(body, /<img [^>]+src="(?:https:\/\/|\.\/assets\/)[^"]+"/)
    assert.ok(body.includes(`<b>${coverageLabels[status]}</b>`))
    assert.match(body, /<p>[^<]+<\/p>/)
  }
  assert.deepEqual(counts, { hero: 57, augment: 171, item: 219, crest: 48, eternal: 16, minor: 96 })
  assert.ok(html.includes(`${rows.length} entries`))
  const note = (name) => rows.find(([, , , body]) => body.includes(`<strong>${name}</strong>`))[3]
  assert.match(note('Court of Roses'), /Adele · Augment/)
  assert.match(note('Bulk'), /Krix · Minor blessing/)
  assert.match(note('Bulk'), /Size does not affect aiming/)
  assert.match(note('Eureka!'), /No FDA level-up/)
  assert.match(note('Countess'), /Partial scaling · Feast/)
  assert.doesNotMatch(html, /<select|autofocus|undefined/)
})

test('new entries remain searchable as unreviewed without inheriting unrelated rules', () => {
  const entry = { id: 'not-reviewed', name: '<unknown> & "new"' }
  const html = coverageDialog({ ...db, items: new Map([...db.items, [entry.id, entry]]) })
  assert.match(html, /data-type="item" data-status="unreviewed"/)
  assert.ok(html.includes('&lt;unknown&gt; &amp; &quot;new&quot;'))
  assert.ok(!html.includes(entry.name))
  assert.equal(coverageFor('hero', undefined).status, 'unreviewed')
  assert.equal(coverageFor('item', db.items.get('liberator')).status, 'unreviewed')
  assert.equal(coverageFor('crest', db.items.get('liberator')).status, 'modeled')
  assert.equal(coverageFor('augment', entry).status, 'unreviewed')
})

test('partial scaling names the component, keeps missing bases distinct from zero and leaves absent slots alone', () => {
  assert.deepEqual(scalingGaps(db, 'aurora'), [])
  assert.match(scalingGaps(db, 'adele')[0], /Acacia true damage/)
  assert.deepEqual(scalingGaps({}, 'unknown'), [])
  const steel = scalingGaps(db, 'steel')
  assert.equal(steel.length, 2)
  assert.match(steel[0], /Punch · Light.*growth is estimated/)
  assert.match(steel[1], /Punch · Heavy.*growth is estimated/)
  const twin = scalingGaps(db, 'twinblast')
  assert.equal(twin.length, 1)
  assert.match(twin[0], /Per bullet.*growth is estimated/)
  const [feast] = scalingGaps(db, 'countess')
  assert.match(feast, /Excludes the magical power modifier/)
  assert.doesNotMatch(feast, /base value is unknown/)
  const example = {
    scaling: {
      hero: {
        passive: [
          { label: 'No base', base: null },
          { label: 'Zero', base: 0 },
          { label: 'Incomplete', base: 0, partial: true },
        ],
      },
    },
  }
  const gaps = scalingGaps(example, 'hero')
  assert.equal(gaps.length, 2)
  assert.match(gaps[0], /No base.*unknown/)
  assert.match(gaps[1], /Incomplete.*incomplete/)
})

test('source gaps surface conflicting base cooldowns and costs without changing combat values', () => {
  const gaps = [...db.heroes.keys()].flatMap((id) => timingGaps(db, id))
  assert.equal(gaps.length, 5)
  assert.match(timingGaps(db, 'adele')[0], /Queen’s Garden.*120\/100\/80s.*1\.14.*120\/95\/75s/)
  assert.match(timingGaps(db, 'kwang')[0], /Base cost.*75.*1\.13.*70/)
  assert.deepEqual(timingGaps({}, 'adele'), [])
  const html = coverageDialog(db)
  const flagged = Array.from(html.matchAll(/<li [^>]*data-source-gap>([\s\S]*?)<\/li>/g), ([, row]) =>
    row.match(/<strong>([^<]+)<\/strong>/)?.[1],
  )
  for (const name of ['Court of Roses', 'Countess', 'Heavy Metal', 'Solaris', 'Kira', 'Endless Hunt'])
    assert.ok(flagged.includes(name), name)
})
