import { readFileSync, writeFileSync } from 'node:fs'
import { extract, dictionary } from './extract.mjs'

const read = (name) => JSON.parse(readFileSync(`data/${name}.json`, 'utf8'))
const names = dictionary(
  Object.fromEntries(['heroes', 'items', 'eternals', 'augments', 'abilities'].map((n) => [n, read(n)])),
)
const pages = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const entries = read('archive').map(({ url }) => {
  const id = url.split('/').pop()
  const lines = pages[id]
  if (
    !Array.isArray(lines) ||
    !lines.some((s) => s.startsWith('# ')) ||
    !lines.some((s) => /Follow us on:|Predecessor is a game made by:/.test(s))
  )
    throw new Error(`Incomplete article: ${id}`)
  return [id, extract(lines, names)]
})
const output = entries.map(
  ([id, { rows, gaps }]) =>
    `${JSON.stringify(id)}:{"gaps":${JSON.stringify(gaps)},"rows":[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]}`,
)
writeFileSync(process.argv[3] ?? 'data/evidence.json', `{\n${output.join(',\n')}\n}\n`)
