// Only changes to the modules used for generation and duels should make a
// previously saved tournament incompatible. Exclude presentation-only releases.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function rulesVersion(root) {
  const seen = new Map()
  const visit = (name) => {
    if (name === 'tournament-version.js' || seen.has(name)) return
    const code = readFileSync(join(root, name), 'utf8')
    seen.set(name, code)
    for (const match of code.matchAll(/(?:from\s+|import\s*\(?\s*)['"]\.\/([\w.-]+\.js)['"]/g))
      visit(match[1])
  }
  // Include generation and combat, excluding browser storage and transport.
  visit('tournament-run.js')
  visit('tournament-pool.js')
  return createHash('sha256')
    .update(JSON.stringify([...seen]))
    .digest('hex')
}

if (import.meta.main) {
  const root = process.argv[2]
  const version = rulesVersion(root)
  writeFileSync(join(root, 'tournament-version.js'), `export const simulationVersion = '${version}'\n`)
}
