// Check the public, server-rendered archive. Never follow URLs supplied by a page.
import { createHash } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { numericTokens } from './extract.mjs'

const origin = 'https://www.predecessorgame.com'
const index = `${origin}/en-US/news/patch-notes`
const slug = (url) => url.split('/').at(-1)
const path = /^\/(?:en-US\/)?news\/(?:patch-notes|announcements)\/[\w.-]+\/?$/
const maxBytes = 12 * 1024 * 1024

export function visible(html) {
  // Ignore embedded hydration data. Preserve split inline spans and whitespace
  // boundaries between blocks, including two list items rendered on one line.
  return html
    .replace(/<!--[\s\S]*?-->|<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/?(?:span|strong|em|i|b|a|small|sup|sub)\b[^>]*>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(?:nbsp|#160|#xa0);/gi, ' ')
    .replace(/&#(?:37|x25);/gi, '%')
    .replace(/&(?:minus|#8722);/gi, '-')
}

export function recent(html) {
  const links = new Set()
  const cleaned = html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
  for (const [, href] of cleaned.matchAll(/<a\b[^>]*?\shref\s*=\s*["']([^"']+)["']/gi)) {
    if (!URL.canParse(href, index)) continue
    const url = new URL(href, index)
    if (url.origin === origin && path.test(url.pathname)) links.add(slug(url.pathname.replace(/\/$/, '')))
  }
  if (links.size < 10) throw new Error('Incomplete archive page')
  return [...links]
}

function counts(tokens) {
  const entries = new Map()
  for (const token of tokens) entries.set(token, (entries.get(token) ?? 0) + 1)
  return entries
}

// Report a specific substitution only with a unique, unchanged two-number
// anchor on both sides within a single source row. Ignore unit-only differences
// for this inference. Other shortages remain available for human review.
function replacements(rows, actual, shortages, text) {
  const windows = new Map()
  const context = (tokens, i) => [tokens[i - 2], tokens[i - 1], tokens[i + 1], tokens[i + 2]].join(' ')
  for (let i = 2; i < actual.length - 2; i++) {
    const key = context(actual, i)
    windows.set(key, windows.has(key) ? null : actual[i])
  }
  const changes = []
  const missing = new Set(shortages.map((x) => x.token))
  for (const { line, tokens, stat } of rows) {
    // Two-value edits lack four numerical neighbors. Require a unique
    // attribute and starting value in both versions of the article instead.
    if (stat && tokens.length === 2 && missing.has(tokens[1])) {
      const [from, expected] = tokens
      const label = stat.toLowerCase()
      if (rows.filter((r) => r.stat?.toLowerCase() === label && r.tokens[0] === from).length !== 1) continue
      const hits = []
      for (const match of text.matchAll(
        /\bfrom\s+(\d+(?:\.\d+)?[%usxg]?)\s+to\s+(\d+(?:\.\d+)?[%usxg]?)(?![\w/%]|[.]\d)/gi,
      )) {
        if (match[1].toLowerCase() !== from) continue
        const prefix = text
          .slice(Math.max(0, match.index - 110), match.index)
          .toLowerCase()
          .trim()
        const name = prefix.replace(/\s+(?:increased|reduced|decreased|changed|raised|lowered|adjusted)$/, '')
        if (name.endsWith(label) && !/\w/.test(name.at(-label.length - 1) ?? ''))
          hits.push(match[2].toLowerCase())
      }
      const [found] = hits
      if (
        hits.length === 1 &&
        found !== expected &&
        found.replace(/[\d.]/g, '') === expected.replace(/[\d.]/g, '')
      ) {
        changes.push({ line, expected, found })
      }
    }
    for (let i = 2; i < tokens.length - 2; i++) {
      const expected = tokens[i]
      if (!missing.has(expected)) continue
      const found = windows.get(context(tokens, i))
      if (found && found !== expected && found.replace(/[\d.]/g, '') === expected.replace(/[\d.]/g, '')) {
        changes.push({ line, expected, found })
      }
    }
  }
  return changes
}

export function comparePage(html, evidence, reference) {
  const header = /<h1\b[^>]*>/i.exec(html)
  if (!header) throw new Error('Missing article heading')
  const body = html.slice(header.index).split(/<footer\b/i, 1)[0]
  const text = visible(body).replace(/\s+/g, ' ')
  const fingerprint = createHash('sha256').update(text.trim()).digest('hex')
  const edited = Boolean(reference && fingerprint !== reference)
  const actual = numericTokens(text)
  const rows = evidence.rows.map(([line, , , stat, numbers, from, to]) => ({
    line,
    stat: from && to ? stat : '',
    tokens: numbers.split(/\s+/).filter(Boolean),
  }))
  const expected = rows.flatMap((row) => row.tokens)
  const observed = counts(actual)
  const shortages = []
  let missing = 0
  for (const [token, count] of counts(expected)) {
    const found = observed.get(token) ?? 0
    if (found < count) {
      shortages.push({ token, expected: count, found })
      missing += count - found
    }
  }
  const incomplete = actual.length < expected.length * 0.65 || missing > Math.max(1, expected.length * 0.45)
  const changes = incomplete ? [] : replacements(rows, actual, shortages, text)
  const gaps = evidence.gaps ?? []
  const status = incomplete
    ? 'incomplete'
    : edited || changes.length
      ? 'changed'
      : !expected.length || missing || gaps.length
        ? 'review'
        : 'matched'
  return {
    status,
    fingerprint,
    edited,
    expected: expected.length,
    observed: actual.length,
    missing,
    shortages,
    changes,
    gaps,
  }
}

export async function download(url, request = fetch, pause = delay) {
  const approved = new URL(url)
  if (approved.origin !== origin || (url !== index && !path.test(approved.pathname)))
    throw new Error('Unexpected origin or path')
  const get = () =>
    request(url, { redirect: 'error', signal: AbortSignal.timeout(15000), headers: { accept: 'text/html' } })
  let response = await get()
  if ([502, 503, 504].includes(response.status) && !response.headers.has('retry-after')) {
    await response.body?.cancel()
    await pause(3000)
    response = await get()
  }
  if (!response.ok) {
    const status = response.status
    await response.body?.cancel()
    const stop = [401, 403, 429].includes(status) || response.headers.has('retry-after')
    throw Object.assign(new Error(`HTTP ${status}`), {
      stop,
      retryAfter: response.headers.get('retry-after'),
    })
  }
  if (!response.headers.get('content-type')?.includes('text/html')) throw new Error('Expected HTML')
  const chunks = []
  let bytes = 0
  for await (const chunk of response.body) {
    bytes += chunk.byteLength
    if (bytes > maxBytes) throw new Error('Oversized HTML')
    chunks.push(chunk)
  }
  const html = Buffer.concat(chunks).toString('utf8')
  if (!/<\/html\s*>/i.test(html)) throw new Error('Truncated response')
  return html
}

export async function monitor({
  archive,
  evidence,
  references = {},
  request = fetch,
  pause = delay,
  now = Date.now,
}) {
  const report = { checkedAt: new Date(now()).toISOString(), latest: [], newArticles: [], articles: [] }
  const deadline = now() + 8 * 60 * 1000
  let stopped = false
  try {
    report.latest = recent(await download(index, request, pause))
    const known = new Set(archive.map((a) => slug(a.url)))
    report.newArticles = report.latest.filter((key) => !known.has(key))
  } catch (error) {
    report.archiveError = error.message
    stopped = true
  }
  let failures = 0
  for (const { url } of archive) {
    const source = evidence[slug(url)]
    if (!source?.rows) {
      report.articles.push({ url, status: 'no baseline', gaps: source?.gaps ?? [] })
      continue
    }
    if (stopped || failures >= 3 || now() > deadline) {
      report.articles.push({ url, status: 'skipped' })
      continue
    }
    await pause(1000)
    try {
      const result = comparePage(await download(url, request, pause), source, references[slug(url)])
      report.articles.push({ url, ...result })
      failures = result.status === 'incomplete' ? failures + 1 : 0
    } catch (error) {
      failures++
      report.articles.push({ url, status: 'failed', error: error.message, retryAfter: error.retryAfter })
      stopped = Boolean(error.stop)
    }
  }
  const tally = Object.create(null)
  for (const { status } of report.articles) tally[status] = (tally[status] ?? 0) + 1
  report.counts = tally
  report.failed = Boolean(
    report.archiveError ||
      report.newArticles.length ||
      tally.changed ||
      tally.incomplete ||
      tally.failed ||
      tally['no baseline'] ||
      tally.skipped ||
      !(tally.matched || tally.review),
  )
  return report
}

export function summary(report) {
  // Only print controlled labels and counts. Keep external data in the JSON file.
  return [
    '## Omeda patch monitor',
    '',
    report.archiveError
      ? 'The archive could not be verified.'
      : `New articles on the first archive page · ${report.newArticles.length}`,
    '',
    ...Object.entries(report.counts).map(([name, n]) => `- ${name} · ${n}`),
    '',
    'Download the patch-monitor artifact for URLs, source lines, numerical differences and incomplete comparisons.',
    'Matched means the tracked text is unchanged and all recorded numbers were located. Image and client-only changes can escape detection.',
    'Review covers ambiguous count differences and known extraction gaps. A changed result indicates an article edit or a possible substitution with matching context.',
    '',
  ].join('\n')
}

if (import.meta.main) {
  const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)))
  const report = await monitor({
    archive: load('archive'),
    evidence: load('evidence'),
    references: load('live-articles'),
  })
  mkdirSync('reports', { recursive: true })
  writeFileSync('reports/monitor.json', JSON.stringify(report, null, 2))
  for (const article of report.articles) {
    if (article.fingerprint)
      console.log('ARTICLE', slug(article.url), article.fingerprint, article.status, article.missing)
  }
  const markdown = summary(report)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown)
  console.log(markdown)
  if (report.archiveError) console.log('Archive unavailable', report.archiveError)
  for (const a of report.articles) {
    if (['incomplete', 'failed', 'changed'].includes(a.status)) console.log(JSON.stringify(a).slice(0, 600))
  }
  if (report.failed) process.exitCode = 1
}
