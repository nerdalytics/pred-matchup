import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { extract, dictionary } from './extract.mjs'
import { comparePage, download, visible } from './monitor.mjs'

const read = (name) => JSON.parse(readFileSync(`data/${name}.json`, 'utf8'))
const slug = (a) => a.url.split('/').pop()

// A new snapshot uses the server-rendered English body. Deliberately keep
// image boundaries even when the alt attribute is absent.
export function articleLines(html) {
  const pos = html.search(/<h1\b/i)
  if (pos < 0 || !/<\/html\s*>/i.test(html)) throw new Error('Article is incomplete')
  const body = html
    .slice(pos)
    .split(/<footer\b/i, 1)[0]
    .replace(/<h([1-6])\b[^>]*>/gi, (_, level) => `\n${'#'.repeat(Number(level))} `)
    .replace(/<img\b[^>]*>/gi, '\n【0†Image: Image†source】\n')
    .replace(/<li\b[^>]*>/gi, '\n  * ')
    .replace(/<\/(?:h[1-6]|li|div|p)>|<br\s*\/?>/gi, '\n')
  return visible(body)
    .replaceAll('&amp;', '&')
    .replaceAll('&#39;', "'")
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
}

export function asFile(entries) {
  const output = entries.map(
    ([id, { rows, gaps }]) =>
      `${JSON.stringify(id)}:{"gaps":${JSON.stringify(gaps)},"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}`,
  )
  return `{\n${output.join(',\n')}\n}\n`
}

if (import.meta.main) {
  const names = dictionary(
    Object.fromEntries(['heroes', 'items', 'eternals', 'augments', 'abilities'].map((n) => [n, read(n)])),
  )
  const archive = read('archive')
  if (process.argv[2] === '--article') {
    const id = process.argv[3]
    const article = archive.find((a) => slug(a) === id)
    if (!article) throw new Error('Add the canonical article to data/archive.json first')
    const html = await download(article.url)
    const result = extract(articleLines(html), names)
    const existing = read('evidence')
    const hashes = read('live-articles')
    const check = comparePage(html, existing[id] ?? result, hashes[id])
    const proposal = { url: article.url, check, previousGaps: existing[id]?.gaps ?? [], ...result }
    mkdirSync('reports', { recursive: true })
    writeFileSync('reports/proposal.json', JSON.stringify(proposal, null, 2))
    if (check.status === 'incomplete') throw new Error('Incomplete article. Inspect reports/proposal.json')
    console.log(`${id} · ${result.rows.length} observations. Inspect reports/proposal.json`)
    if (process.argv[4] === '--record') {
      // Preserve known limitations until a reviewer checks the embedded content.
      existing[id] = { ...result, gaps: [...(existing[id]?.gaps ?? []), ...result.gaps] }
      hashes[id] = check.fingerprint
      writeFileSync('data/evidence.json', asFile(archive.map((a) => [slug(a), existing[slug(a)]])))
      writeFileSync('data/live-articles.json', `${JSON.stringify(hashes, null, 2)}\n`)
    }
  } else {
    const pages = JSON.parse(readFileSync(process.argv[2], 'utf8'))
    const entries = archive.map((a) => {
      const id = slug(a)
      const lines = pages[id]
      if (
        !Array.isArray(lines) ||
        !lines.some((s) => s.startsWith('# ')) ||
        !lines.some((s) => /Follow us on:|Predecessor is a game made by:/.test(s))
      )
        throw new Error(`Incomplete article: ${id}`)
      return [id, extract(lines, names)]
    })
    writeFileSync(process.argv[3] ?? 'data/evidence.json', asFile(entries))
  }
}
