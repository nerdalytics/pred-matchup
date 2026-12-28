import assert from 'node:assert/strict'
import test from 'node:test'
import { questions, questionsFor } from '../coverage-questions.js'
import {
  coverageDialog,
  coverageFor,
  coverageLabels,
  heroGaps,
  scalingGaps,
  timingGaps,
} from '../coverage-view.js'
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
  assert.equal(gaps.length, 4)
  assert.deepEqual(timingGaps(db, 'wukong'), [])
  assert.match(timingGaps(db, 'adele')[0], /Queen’s Garden.*120\/100\/80s.*1\.14.*120\/95\/75s/)
  assert.match(timingGaps(db, 'kwang')[0], /Base cost.*75.*1\.13.*70/)
  assert.deepEqual(timingGaps({}, 'adele'), [])
  const html = coverageDialog(db)
  const flagged = Array.from(
    html.matchAll(/<li [^>]*data-source-gap>([\s\S]*?)<\/li>/g),
    ([, row]) => row.match(/<strong>([^<]+)<\/strong>/)?.[1],
  )
  for (const name of ['Court of Roses', 'Countess', 'Heavy Metal', 'Solaris', 'Kira', 'Endless Hunt'])
    assert.ok(flagged.includes(name), name)
})

test('numbered questions stay attached to the same mechanics across catalogue orders and resolutions', () => {
  const keys = new Set()
  const rendered = coverageDialog({ ...db, heroes: new Map([...db.heroes].reverse()) })
  const refs = new Set(Array.from(rendered.matchAll(/data-question="(\d+)"/g), (m) => Number(m[1])))
  for (const { number, title, detail, sources, kind } of questions) {
    assert.ok(Number.isSafeInteger(number) && number > 0 && !keys.has(number), number)
    assert.ok(title.endsWith('?') && detail.length > 20, number)
    assert.ok(['resolved', 'estimate', 'source'].includes(kind), number)
    if (kind === 'resolved') {
      assert.ok(sources.length, number)
      for (const [label, url] of sources) {
        assert.ok(label, number)
        assert.equal(new URL(url).protocol, 'https:')
      }
    }
    keys.add(number)
  }
  assert.deepEqual(refs, keys)
  for (const id of db.heroes.keys()) {
    for (const warning of heroGaps(db, id)) {
      assert.match(warning, /^#\d+ /)
      for (const [, number] of warning.matchAll(/#(\d+)/g))
        assert.ok(
          questionsFor('hero', id).some((q) => q.number === Number(number) && q.kind === 'source'),
          warning,
        )
    }
  }
  const ids = (type, id) => questionsFor(type, id).map((q) => q.number)
  assert.deepEqual(ids('hero', 'adele'), [1, 2, 3, 4, 169])
  assert.deepEqual(ids('augment', 'court-of-roses'), [5])
  assert.deepEqual(ids('item', 'adele'), [])
  assert.ok(ids('item', 'solaris').includes(14) && ids('hero', 'kira').includes(14))
  for (const [, attributes, body] of rendered.matchAll(/<li data-coverage-row([^>]*)>([\s\S]*?)<\/li>/g)) {
    assert.equal(
      attributes.includes('data-source-gap'),
      body.includes('data-kind="source"'),
      body.match(/<strong>([^<]*)/)?.[1],
    )
  }
})

test('resolved documentation stays separate from missing combat rules and open measurements', () => {
  const questionsOf = (type, id, kind) =>
    questionsFor(type, id)
      .filter((q) => q.kind === kind)
      .map((q) => q.number)
  assert.deepEqual(questionsOf('hero', 'wukong', 'source'), [])
  assert.deepEqual(questionsOf('hero', 'wukong', 'resolved'), [6])
  assert.deepEqual(questionsOf('hero', 'the-fey', 'resolved'), [7])
  assert.ok(questionsOf('hero', 'the-fey', 'source').includes(23))
  assert.deepEqual(questionsOf('augment', 'roar-of-torment', 'source'), [])
  assert.deepEqual(questionsOf('augment', 'tyrant-of-thorns', 'resolved'), [10, 69])
  assert.equal(coverageFor('augment', { id: 'tyrant-of-thorns' }).status, 'partial')
  assert.deepEqual(questionsOf('minor', 'mending', 'source'), [54])
  assert.ok(questionsOf('item', 'frosted-lure', 'estimate').includes(114))
  assert.deepEqual(questionsOf('item', 'frosted-lure', 'resolved'), [148])
})

test('patch answers keep their numbers and linked evidence can still leave a question open', () => {
  const html = coverageDialog(db)
  const find = (n) => questions.find((q) => q.number === n)
  for (const n of [26, 61, 65, 82, 85, 100, 125, 134, 140, 156, 173, 177]) {
    assert.equal(find(n).kind, 'resolved', n)
    assert.ok(find(n).sources.length, n)
  }
  for (const n of [4, 12, 33, 39, 166, 167]) {
    const q = find(n)
    assert.ok(q.likely && q.kind === 'source' && q.sources.length >= 2, n)
    assert.ok(html.includes(`data-question="${n}" data-kind="source" data-likely`))
  }
  assert.equal(find(20).kind, 'source')
  assert.match(find(20).detail, /300 units for Kiba.*1,300.*Line Tempo.*1,650/)
  assert.equal(find(171).kind, 'estimate')
  assert.match(find(171).detail, /exactly one target/)
  const revisions = new Set()
  for (const q of questions)
    for (const [label, url] of q.sources ?? []) {
      assert.ok(label && new URL(url).protocol === 'https:', q.number)
      if (url.includes('predecessor-patch-data')) revisions.add(url.split('/blob/')[1].split('/')[0])
    }
  assert.equal(revisions.size, 1)
})
