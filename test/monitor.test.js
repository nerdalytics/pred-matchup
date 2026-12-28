import assert from 'node:assert/strict'
import test from 'node:test'
import { comparePage, monitor, recent, summary } from '../scripts/monitor.mjs'

const archive = Array.from({ length: 10 }, (_, i) => ({
  url: `https://www.predecessorgame.com/en-US/news/patch-notes/test-${i}`,
}))
const index = `<html>${archive.map(({ url }) => `<a href="${url}">Read more</a>`).join('')}</html>`
const row = (numbers) => [40, 'Heroes', 'Sample', 'Damage', numbers, null, null]
const source = { rows: [row('10 20 30 40 50')], gaps: [] }
const evidence = Object.fromEntries(archive.map(({ url }) => [url.split('/').at(-1), source]))
const page = (text) => `<html><nav>99</nav><h1>Update</h1><p>${text}</p><footer>30</footer></html>`
const response = (body, status = 200, headers = {}) =>
  new Response(body, { status, headers: { 'content-type': 'text/html', ...headers } })
function fixtures({
  article = () => response(page('10 20 30 40 50')),
  home = () => response(index),
  ...opts
} = {}) {
  const calls = []
  const pauses = []
  const result = monitor({
    archive,
    evidence,
    pause: async (ms) => pauses.push(ms),
    request: async (url, options) => {
      calls.push(url)
      assert.equal(options.redirect, 'error')
      return url.endsWith('/patch-notes') ? home() : article(url)
    },
    ...opts,
  })
  return { calls, pauses, result }
}

test('discovery deduplicates locale links and ignores fake links and off-site URLs', () => {
  const html = `${index}<a href="/news/patch-notes/test-0">Same</a><a href='/news/announcements/latest_1.2'>New</a>
    <a href='https://other.invalid/news/patch-notes/one'>Wrong host</a>
    <a href='https://[bad'>Broken</a><script><a href="/news/patch-notes/hidden"></a></script>`
  assert.equal(recent(html).length, 11)
  assert.equal(recent(html).at(-1), 'latest_1.2')
})

test('split values, list boundaries and hidden data do not invent changes', () => {
  const data = { rows: [row('150 180 1.2% 2% 1s 700u')] }
  const html = page('150</p><p><strong>180</strong> 1.<span>2</span>&#37; 2% 1s 700u<script>55</script>')
  const result = comparePage(html, data)
  assert.equal(result.status, 'matched')
  assert.equal(result.observed, 6)
  assert.equal(comparePage(page('10 20 40 50<script>30</script>'), source).status, 'review')
  assert.equal(comparePage(page('10 20 30'), source).status, 'incomplete')
  assert.throws(() => comparePage('<h2>Challenge</h2>', source), /heading/)
})

test('only flag a substitution with matching neighbors and a missing occurrence', async () => {
  const article = () => response(page('10 20 35 40 50'))
  const report = await fixtures({ article }).result
  assert.equal(report.failed, true)
  assert.equal(report.counts.changed, 10)
  assert.deepEqual(report.articles[0].changes, [{ line: 40, expected: '30', found: '35' }])
  assert.equal(comparePage(page('10 20 35 40 50 10 20 45 40 50'), source).status, 'review')
  assert.equal(comparePage(page('10 20 30% 40 50'), source).status, 'review')
  assert.equal(comparePage(page('10 20 30 40 50'), { ...source, gaps: [[4, 'embedded']] }).status, 'review')
  assert.deepEqual(comparePage(page('10 20 30 40 50'), { rows: [...source.rows, row('10')] }).shortages, [
    { token: '10', expected: 2, found: 1 },
  ])
})

test('new articles are reported without fetching untrusted links or writing them into Markdown', async () => {
  const key = 'new-patch'
  const { calls, result } = fixtures({ home: () => response(index.replace('test-5', key)) })
  const report = await result
  assert.deepEqual(report.newArticles, [key])
  assert.deepEqual(report.newUrls, [`https://www.predecessorgame.com/en-US/news/patch-notes/${key}`])
  assert.equal(calls.length, 11)
  assert.equal(report.failed, true)
  assert.doesNotMatch(summary(report), /new-patch/)
  assert.match(summary(report), /New articles on the first archive page · 1/)
  const clean = await fixtures().result
  assert.equal(clean.failed, false)
  assert.equal(clean.counts.matched, 10)
})

test('partial archive and rate limit failures stop requests, preserving skipped comparisons', async () => {
  for (const body of ['<html></html>', '<html>partial']) {
    const { calls, result } = fixtures({ home: () => response(body) })
    const report = await result
    assert.equal(calls.length, 1)
    assert.equal(report.failed, true)
    assert.equal(report.counts.skipped, 10)
    assert.match(summary(report), /could not be verified/)
  }
  for (const status of [403, 429, 503]) {
    const { calls, result } = fixtures({ article: () => response('busy', status, { 'retry-after': '90' }) })
    const report = await result
    assert.equal(calls.length, 2)
    assert.equal(report.articles[0].error, `HTTP ${status}`)
    assert.equal(report.articles[0].retryAfter, '90')
    assert.equal(report.counts.skipped, 9)
    assert.equal(report.failed, true)
  }
})

test('temporary errors get one bounded retry with backoff and incomplete runs fail', async () => {
  const { calls, pauses, result } = fixtures({ article: () => response('error', 502) })
  const report = await result
  assert.equal(calls.length, 7)
  assert.equal(pauses.filter((n) => n === 3000).length, 3)
  assert.equal(report.counts.failed, 3)
  assert.equal(report.counts.skipped, 7)
  assert.equal((await fixtures({ article: () => response(page('10')) }).result).counts.incomplete, 3)
  const missing = await fixtures({ evidence: {} }).result
  assert.equal(missing.counts['no baseline'], 10)
  assert.equal(missing.failed, true)
  let clock = 0
  assert.equal((await fixtures({ now: () => (clock += 500000) }).result).counts.skipped, 10)
  const invalid = await fixtures({
    article: () => response('{}', 200, { 'content-type': 'application/json' }),
  }).result
  assert.match(invalid.articles[0].error, /Expected HTML/)
  const bad = await fixtures({ archive: [{ url: 'https://other.invalid/test-0' }] }).result
  assert.match(bad.articles[0].error, /origin/)
})

test('two-value edits need a unique stat and starting value', () => {
  const data = { rows: [[42, 'Hero', '', 'Health growth', '118 121', '118', '121']] }
  const statement = 'Health growth changed from 118 to <b>124</b>.'
  const changed = comparePage(page(statement), data)
  assert.deepEqual(changed.changes, [{ line: 42, expected: '121', found: '124' }])
  assert.equal(comparePage(page(statement.repeat(2)), data).status, 'review')
  assert.equal(comparePage(page('Mana growth changed from 118 to 120.'), data).status, 'review')
  assert.equal(comparePage(page('Health growth changed from 118 to 121.'), data).status, 'matched')
  assert.equal(comparePage(page('Health growth changed from 118 to 120%.'), data).status, 'review')
})

test('track insertions, reversals and explanations even when the same numbers remain', async () => {
  const text = '10 20 30 40 50'
  const { fingerprint } = comparePage(page(text), source)
  assert.equal(comparePage(page(text), source, fingerprint).status, 'matched')
  for (const updated of [
    '10 20 40 30 50',
    '10 20 30 40 50 60',
    '10 20 30 40 50%',
    '10 20 30 40 50 seconds',
  ]) {
    assert.equal(comparePage(page(updated), source, fingerprint).status, 'changed')
  }
  assert.equal((await fixtures({ references: { 'test-1': 'changed' } }).result).failed, true)
  const noNumbers = comparePage(page('Preview'), { rows: [] })
  assert.equal(noNumbers.status, 'review')
  assert.equal(comparePage(page('Updated preview'), { rows: [] }, noNumbers.fingerprint).status, 'changed')
})

test('ignore misleading markup, embedded documents and script end tags with attributes', () => {
  const hidden =
    '<script><h1>123</h1></script\t\n extra><iframe srcdoc=">">234</iframe><template><h1>456</h1></template>'
  assert.throws(() => comparePage(hidden, source), /heading/)
  const result = comparePage(page(`${hidden}<span title="3 > 4">10 20 30 40 50</span>`), source)
  assert.equal(result.observed, 5)
  assert.equal(result.status, 'matched')
  assert.equal(recent(`${index}<template><a href="/news/patch-notes/unpublished"></a></template>`).length, 10)
})

test('track ordered image-only headings without fetching linked files', () => {
  const html = page(
    `<img src="https://d3tyjtqxpxwenc.cloudfront.net/abc/Web_Banner_Argus_6674157027.png"><img src="/_next/image?url=%2Fbanner.png"><img src="https://other.invalid/example.png"><img>10 20 30 40 50`,
  )
  assert.deepEqual(comparePage(html, source).images, [
    'Web_Banner_Argus_6674157027.png',
    'banner.png',
    '',
    '',
  ])
})

test('changing a banner without editing the numbers triggers the monitor', () => {
  const html = page('<img src="/Argus.png">10 20 30 40 50')
  const { fingerprint } = comparePage(html, source)
  const changed = comparePage(html, { rows: [[...source.rows[0], 1]], images: ['Murdock.png'] }, fingerprint)
  assert.equal(changed.imagesEdited, true)
  assert.equal(changed.status, 'changed')
  assert.equal(comparePage(html, { ...source, images: ['Argus.png'] }, fingerprint).status, 'matched')
})

test('ignore rotating navigation cards while detecting newly added gameplay headings', () => {
  const sample = {
    ...source,
    images: ['firefox_promo.jpg', 'Web_Banner_Crunch_4d908f1aa0.png', '1_19_Header.png'],
  }
  const current = page(
    '<img src="/Web_Banner_Crunch_4d908f1aa0.png">10 20 30 40 50<img src="/new-teaser.png">',
  )
  assert.equal(comparePage(current, sample).status, 'matched')
  assert.equal(comparePage(current.replace('Crunch', 'Argus'), sample).status, 'changed')
})
test('retry a transient missing article once without accepting a persistent 404', async () => {
  let counter = 0
  const { result } = fixtures({
    article: () => (counter++ === 0 ? response('', 404) : response(page('10 20 30 40 50'))),
  })
  assert.equal((await result).counts.matched, 10)
  const persistent = await fixtures({ article: () => response('', 404) }).result
  assert.equal(persistent.failed, true)
  assert.equal(persistent.counts.failed, 3)
})

test('a reviewed marker leaves other gaps, article changes and numeric mismatches visible', async () => {
  const reviewedBlocks = [[115, 'embedded-entry-block', 'After newsletter']]
  const raw = { ...source, gaps: [[115, 'embedded-entry-block']] }
  const html = page('10 20 30 40 50')
  const { fingerprint } = comparePage(html, raw)
  const { result } = fixtures({
    archive: [{ ...archive[0], reviewedBlocks }, ...archive.slice(1)],
    evidence: { ...evidence, 'test-0': raw, 'test-1': raw },
  })
  const report = await result
  assert.equal(report.articles[0].status, 'matched')
  assert.equal(report.articles[1].status, 'review')
  const extra = { ...raw, gaps: [...raw.gaps, [120, 'embedded-entry-block'], [115, 'heading-4']] }
  assert.deepEqual(comparePage(html, extra, fingerprint, reviewedBlocks).gaps, extra.gaps.slice(1))
  assert.equal(comparePage(page('10 20 40 50'), raw, undefined, reviewedBlocks).status, 'review')
  const changed = comparePage(page('10 20 30 40 50 updated'), raw, fingerprint, reviewedBlocks)
  assert.equal(changed.status, 'changed')
  assert.deepEqual(changed.gaps, raw.gaps)
})
