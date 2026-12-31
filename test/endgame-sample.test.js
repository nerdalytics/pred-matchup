import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { endgameDuels } from '../endgame.js'
import { db } from '../qa/fight-fixture.js'

test('the isolated compiler sample reconstructs the same duels as the production catalog', (t) => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'pred-replay-'))
  t.after(() => dir.remove())
  const run = (...args) =>
    execFileSync(process.execPath, args, {
      cwd: resolve(import.meta.dirname, '..'),
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    })
  const field = JSON.parse(run('qa/endgame-sample.mjs'))
  assert.equal(field.tasks.length, 256)
  field.tasks = [field.tasks[0], field.tasks.at(-1)]
  const path = join(dir.path, 'sample.json')
  writeFileSync(path, JSON.stringify(field))
  const results = run('qa/score-endgame-sample.mjs', path)
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const score = endgameDuels(db, field.groups)
  assert.deepEqual(
    results,
    field.tasks.map(([i, j]) => score(i, j)),
  )
})
