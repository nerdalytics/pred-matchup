// Only changes to the modules used for generation and duels should make a
// previously saved tournament incompatible. Exclude presentation-only releases.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Follow every local dependency. Presentation code may import rules, but
// rules must never import presentation code, even through a re-export.
export function ruleModules(root) {
  const seen = new Map()
  const visit = (name) => {
    if (seen.has(name)) return
    const code = readFileSync(join(root, name), 'utf8')
    seen.set(name, code)
    for (const match of code.matchAll(/(?:from\s*|import\s*\(?\s*)['"]\.\/([\w.-]+\.js)['"]/g))
      visit(match[1])
  }
  // Include generation and combat, excluding browser storage and transport.
  visit('tournament-run.js')
  visit('tournament-pool.js')
  visit('endgame.js')
  visit('tournament-evaluator.js')
  return seen
}

export function rulesVersion(root) {
  const digest = createHash('sha256')
    .update(JSON.stringify([...ruleModules(root)]))
    .digest('hex')
  // Only this exact optimized graph replays the rules from 15c139b. Keep
  // all modules in the hash. Any further edit gets its own identity again.
  if (digest === 'bbf9a8ae9d12f419f71f6bb79856fb3563fa7c231a3c8de7b9d95a917b8f02f2')
    return '3ae25a88f1f51eecf8c8496d6f23bc33ba97c66bcad8fc73cc2c2576629e4ea6'
  return digest
}

if (import.meta.main) {
  const root = process.argv[2]
  const version = rulesVersion(root)
  writeFileSync(join(root, 'tournament-version.js'), `export const simulationVersion = '${version}'\n`)
}
