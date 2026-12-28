import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs'
import { buildIndex } from './patch-index.mjs'

const games = ['history-legacy', 'patch-history']
const files = ['archive', 'evidence', ...games]
const read = (name) => JSON.parse(readFileSync(`data/${name}.json`, 'utf8'))
const origins = /^https:\/\/www\.predecessorgame\.com\/en-US\/news\/(announcements|patch-notes)\/[\w.-]+$/
const mirror = /^https:\/\/predecessor\.wiki\.gg\/wiki\/[\w.%&'-]+$/
const slots = new Set(['basic', 'passive', 'primary', 'secondary', 'alternative', 'ultimate', 'general'])

export function audit(archive, evidence, ...histories) {
  const urls = new Set(archive.map((a) => a.url))
  const keys = new Set(archive.map((a) => a.url.split('/').pop()))
  assert.equal(archive.length, urls.size, 'Duplicate URL')
  assert.equal(archive.length, keys.size, 'Duplicate article key')
  assert.deepEqual(new Set(Object.keys(evidence)), keys, 'Evidence must match the archive')
  const seen = new Set()
  for (const history of histories) {
    for (const [version, patch] of Object.entries(history.patches)) {
      assert.ok(!seen.has(version), `Repeated version ${version}`)
      assert.ok(urls.has(patch.url), `Missing source for ${version}`)
      seen.add(version)
    }
    for (const [id, rows] of Object.entries(history.heroes)) {
      for (const row of rows) {
        assert.ok(
          history.patches[row.version] &&
            slots.has(row.slot) &&
            row.stat &&
            (row.before != null || row.after != null),
          `Untraceable ${id} in ${row.version}`,
        )
        if (row.confidence === 'community') assert.match(row.source, mirror)
        else if (row.source) assert.ok(urls.has(row.source), `Unexpected source for ${id}`)
      }
    }
  }
  const result = buildIndex(archive, evidence, ...histories)
  for (const item of result.articles) {
    assert.match(item.url, origins)
    assert.ok(item.title && item.scope && item.kind)
    let last = -1
    for (const row of item.rows) {
      const [line, group, , , values, from, to] = row
      assert.ok(
        (row.length === 7 ||
          (row.length === 8 && Number.isInteger(row[7]) && row[7] > 0 && item.images[row[7] - 1])) &&
          Number.isInteger(line) &&
          line >= last &&
          group &&
          /^\d/.test(values) &&
          Boolean(from) === Boolean(to),
        `Invalid observation in ${item.url} at ${line}`,
      )
      last = line
    }
    const raw = evidence[item.url.split('/').pop()].gaps
    const reviewed = item.reviewedBlocks ?? []
    assert.equal(raw.length - item.gaps.length, reviewed.length, 'Stale block review')
    for (const [line, kind, section] of reviewed) {
      assert.ok(section && raw.some(([l, t]) => l === line && t === kind), 'Missing reviewed marker')
    }
    for (const [line, kind] of item.gaps) assert.ok(Number.isInteger(line) && kind)
  }
  const articles = result.articles.map(({ url, heroCount, rows, gaps, reviewedBlocks }) => ({
    url,
    heroCount,
    observations: rows.length,
    pairs: rows.filter((r) => r[5]).length,
    gaps,
    reviewedBlocks,
    unlabeledPairs: rows.filter((r) => r[5] && (!r[2] || !r[3])).length,
  }))
  return { ...result, articles }
}

if (import.meta.main) {
  const data = files.map(read)
  const report = audit(...data)
  const references = read('live-articles')
  const keys = Object.keys(data[1])
  assert.deepEqual(
    new Set(Object.keys(references)),
    new Set(keys),
    'Missing or stale live article references',
  )
  for (const key of keys) assert.match(references[key], /^[a-f0-9]{64}$/, key)
  const hashes = Object.fromEntries(
    files.map((file, i) => [file, createHash('sha256').update(JSON.stringify(data[i])).digest('hex')]),
  )
  const { totals, issues, articles } = report
  const baseline = {
    totals,
    hashes,
    findings: createHash('sha256').update(JSON.stringify(issues)).digest('hex'),
  }
  mkdirSync('reports', { recursive: true })
  writeFileSync('reports/patch-audit.json', JSON.stringify(report, null, 2))
  const summary = `## Patch audit\n\n${totals.articles} articles · ${totals.versions} versions · ${totals.heroRecords} hero records (${totals.community} from Wiki.gg)\n\n${totals.observations} numeric observations · ${totals.pairs} candidate transitions · ${totals.issues} discontinuities for review · ${totals.gaps} open extraction gaps · ${totals.reviewedBlocks} reviewed blocks\n\n${articles.reduce((n, a) => n + a.unlabeledPairs, 0)} candidate transitions lack a named subject or stat. See the report for sources.\n`
  console.log(summary)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary)
  if (process.argv.includes('--record'))
    writeFileSync('data/audit.json', `${JSON.stringify(baseline, null, 2)}\n`)
  else
    assert.deepEqual(
      baseline,
      read('audit'),
      'Review reports/patch-audit.json before recording a new baseline',
    )
}
