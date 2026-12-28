import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { extract, dictionary, numericTokens } from '../scripts/extract.mjs'
import { articleLines, asFile } from '../scripts/import-evidence.mjs'
import { audit } from '../scripts/patch-audit.mjs'
import { records } from '../history.js'

const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)))
const [archive, evidence, old, current] = ['archive', 'evidence', 'history-legacy', 'patch-history'].map(data)
const names = dictionary(
  Object.fromEntries(['heroes', 'items', 'eternals', 'augments', 'abilities'].map((n) => [n, data(n)])),
)

test('all catalogued sources join to the audit, with mirrors and alternate launches preserved', () => {
  const { articles, issues, totals } = audit(archive, evidence, old, current)
  assert.deepEqual(totals, data('audit').totals)
  assert.equal(
    articles.reduce((n, a) => n + a.heroCount, 0),
    totals.heroRecords,
  )
  assert.ok(articles.some((a) => a.url.endsWith('/predecessor-hotfix-v0-1-1') && !a.heroCount))
  assert.ok(articles.find((a) => a.url.endsWith('/early-access-patch-v0-18')).heroCount >= 43)
  assert.ok(articles.some((a) => a.gaps.some(([, type]) => type === 'embedded-entry-block')))
  assert.ok(issues.some((i) => i.hero === '@Equipment'))
  assert.ok(issues.every((i) => i.url && i.previousUrl))
  assert.ok(issues.some((i) => i.url.includes('wiki.gg') || i.previousUrl.includes('wiki.gg')))
  const flags = issues.filter((i) => i.hero === 'murdock')
  const html = records(current, 'murdock', 'alternative', '1.17', flags)
  assert.match(html, /Value mismatch · position 5/)
  assert.match(html, /Patch_Notes_1\.15\.3/)
  assert.match(records(old, 'phase', 'all', '0.12.2'), /Community · Wiki.gg/)
  assert.match(records(old, 'aurora', 'all', '0.18'), /additional source/)
})

test('an orphaned, duplicated or misattributed observation fails verification', () => {
  const article = archive[0]
  const key = article.url.split('/').pop()
  const e = { [key]: { rows: [], gaps: [] } }
  assert.throws(() => audit([article], {}), /Evidence must match/)
  assert.throws(() => audit([article, article], e), /Duplicate URL/)
  assert.throws(() => audit([article], e, old), /Missing source/)
  const history = {
    heroes: {
      sample: [{ version: '1', stat: 'Test', slot: 'general', after: '5', source: 'https://example.com' }],
    },
    patches: { 1: { url: article.url } },
  }
  assert.throws(() => audit([article], e, history), /Unexpected source/)
  e[key].rows.push([1, 'Hero', '', 'Health', '5 6', '5', ''])
  assert.throws(() => audit([article], e), /Invalid observation/)
})

test('record all numeric tokens, separate inline changes, keep the unit and reset image-only subjects', () => {
  const { rows, gaps } = extract(
    [
      'junk 42',
      '# Patch 1.7',
      '## Item Balance',
      '#### Alchemical Rod / Azure Core',
      '> - Cost changed from 1,550g to 1,500g.- Mana increased from 5 to 7.',
      '【53†Image: Image†cdn】',
      '- Physical Power changed from 30 to 32.',
      '[Unsupported block type: embedded-entry-block]',
      '## Gameplay Changes',
      '#### Blink:',
      '◆ Range decreased from 850u to 700u.',
      '## Hero Balance',
      '### Murdock',
      '#### Buckshot [Alternate]:',
      '◆ Damage changed from 60/85/110/135/160 to 60/90/120/150/180.',
      'Follow us on:',
      'junk 999',
    ],
    names,
  )
  assert.deepEqual(gaps, [[7, 'embedded-entry-block']])
  assert.equal(rows.length, 6)
  assert.deepEqual(rows[1], [
    4,
    'Equipment',
    'Alchemical Rod / Azure Core',
    'Cost',
    '1550g 1500g',
    '1,550g',
    '1,500g',
  ])
  assert.deepEqual(rows[2].slice(3), ['Mana', '5 7', '5', '7'])
  assert.equal(rows[3][2], '')
  assert.deepEqual(rows[4].slice(1), ['Systems', 'Blink', 'Range', '850u 700u', '850u', '700u'])
  assert.equal(rows[5][2], 'Murdock · Buckshot')
  assert.equal(rows[5][5], '60/85/110/135/160')
  assert.deepEqual(numericTokens('1.25s at 70%, 18,000 units'), ['1.25s', '70%', '18000'])
})

test('live article extracts preserve headings and ordered measurements without navigation or scripts', () => {
  const text =
    '<html><nav>99</nav><h1>Update</h1><h2>Items</h2><h3>Stonewall</h3><li>Cost changed from 2500 to 2600.</li><img src="placeholder"><p>Health changed from 40 to 50.</p><script>23</script><footer>2025</footer></html>'
  const lines = articleLines(text)
  const candidate = extract(lines, names)
  assert.equal(candidate.rows.length, 2)
  assert.equal(candidate.rows[0][2], 'Stonewall')
  assert.equal(candidate.rows[1][2], '')
  assert.equal(candidate.rows[0][6], '2600')
  assert.deepEqual(JSON.parse(asFile([['article', candidate]])), { article: candidate })
  assert.throws(() => articleLines('<h1>Partial</h1>'), /incomplete/)
})

test('import text decodes HTML entities once', () => {
  const html = '<html><h1>Patch</h1><p>O&#39;Brien &amp; &amp;#39; &#37;</p></html>'
  assert.deepEqual(articleLines(html), ['# Patch', "O'Brien & &#39; %"])
})

test('resolve image-only subjects when the ordered image count and filename match', () => {
  const lines = [
    '# Patch',
    '## Item Balance',
    '【73†Image: Image†cdn】',
    '- Physical Power decreased from 50 to 45.',
    '【74†Image: Image†cdn】',
    '- Physical Power decreased from 60 to 50.',
  ]
  const images = ['Web_Banner_Items_Demolisher_4ad59e6757.png', 'Web_Banner_Items_Unknown_1234567890.png']
  const result = extract(lines, names, images)
  assert.equal(result.rows[0][2], 'Demolisher')
  assert.equal(result.rows[0][7], 1)
  assert.equal(result.rows[1][2], '')
  assert.equal(extract(lines, names, images.slice(0, 1)).rows[0][2], '')
  assert.equal(
    extract(lines, names, ['Web_Banner_Eternal_Demolisher_4ad59e6757.png', images[1]]).rows[0][2],
    '',
  )
})
test('keep minion, camp and mode-specific effects distinct', () => {
  const lines = [
    '# Patch',
    '## Systems',
    '### Minions',
    '#### Melee',
    '- Health increased from 400 to 410.',
    '### Black Camp (3)',
    '#### Large',
    '- Attack speed increased from 0.6 to 0.7.',
    '## ARAM',
    '## Kill Gold',
    '- Base gold decreased from 60 to 50.',
  ]
  const { rows } = extract(lines, names)
  assert.deepEqual(
    rows.filter((r) => r[5]).map((r) => r[2]),
    ['Melee Minion', 'Black Camp (3) · Large', 'ARAM · Kill Gold'],
  )
})

test('retain exceptions when a banner is misnamed or interrupts the previous skill', () => {
  const cases = [
    ['early-access-patch-v0-12', 176, 'Crunch · ReCrunch'],
    ['early-access-patch-v0-12', 178, 'Crunch · ReCrunch'],
    ['predecessor-patch-v-0-6', 350, 'Steel'],
    ['Patch_notes_1.14', 2656, 'ARAM · Adele'],
    ['PatchNotes_1.19', 704, 'Boris'],
    ['Patch_Notes_1.19.1', 533, 'Terminus'],
  ]
  for (const [id, line, name] of cases) assert.equal(evidence[id].rows.find((r) => r[0] === line)?.[2], name)
  const lines = [
    '# Test',
    '#### ReCrunch [R]:',
    '【39†Image: Image†cdn】',
    '- Healing decreased from 20 to 10.',
    '#### Rad Rounds [E]:',
    '- Damage increased from 2 to 3.',
  ]
  const { rows } = extract(lines, names, ['patch_drongo_7ff62e6035.png'])
  assert.equal(rows[0][2], 'Crunch · ReCrunch')
  assert.match(rows[1][2], /^Drongo/)
})

test('the two reviewed archive markers stay in evidence and keep the original hero sources', () => {
  const { articles } = audit(archive, evidence, old, current)
  for (const [suffix, line, count] of [
    ['early-access-patch-v0-12-2', 115, 20],
    ['early-access-balance-patch-v0-13-3', 132, 44],
  ]) {
    const article = articles.find((a) => a.url.endsWith(`/${suffix}`))
    assert.deepEqual(evidence[suffix].gaps, [[line, 'embedded-entry-block']])
    assert.deepEqual(article.gaps, [])
    assert.equal(article.reviewedBlocks[0][0], line)
    assert.equal(article.heroCount, count)
  }
  assert.deepEqual(articles.find((a) => a.url.endsWith('/early-access-patch-v0-13')).gaps, [
    [327, 'embedded-entry-block'],
  ])
  const changed = structuredClone(archive)
  changed.find((a) => a.version === '0.12.2').reviewedBlocks[0][0]++
  assert.throws(() => audit(changed, evidence, old, current), /Stale block review/)
})

test('ordinary HTML table text survives extraction and an unavailable embed stays explicit', () => {
  const lines = articleLines(
    '<html><body><h1>Patch 0.13</h1><table><tr><td>20,000</td><td>Profile icon</td></tr></table><p>[Unsupported block type: embedded-entry-block]</p></body></html>',
  )
  assert.match(lines.join(' '), /20,000\s+Profile icon/)
  const { gaps } = extract(lines, names)
  assert.deepEqual(
    gaps.map(([, kind]) => kind),
    ['embedded-entry-block'],
  )
})
