// Run separately from the fast tests. Every uncached score comes from the
// production duel workers, including the clean reference for each patch.
import assert from 'node:assert/strict'
import { hash } from 'node:crypto'
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { db as source } from '../qa/fight-fixture.js'
import { sharedRounds } from '../tournament-checkpoint.js'
import * as jobs from './shared-rounds.mjs'
import { createCache, runCached } from './tournament-reuse.mjs'

const standard = { ...jobs, runCached }
const ids = ['kira', 'murdock', 'grux']
const roster = { ...source, heroes: new Map(ids.map((id) => [id, source.heroes.get(id)])) }
const stages = [20, 30, sharedRounds]

// Change the actual random seed for both rebuilt paths in a disposable
// checkout. Worker threads import this copy too. Never edit the user's tree.
async function changedRules(directory) {
  const root = resolve(import.meta.dirname, '..')
  mkdirSync(directory)
  for (const name of readdirSync(root))
    if (name.endsWith('.js') || name === 'package.json') copyFileSync(join(root, name), join(directory, name))
  for (const name of ['data', 'scripts', 'qa/fight-fixture.js'])
    cpSync(join(root, name), join(directory, name), { recursive: true })
  const file = join(directory, 'tournament-engine.js')
  const original = readFileSync(file, 'utf8')
  const changed = original.replace('2654435761', '2654435763')
  assert.notEqual(changed, original)
  writeFileSync(file, changed)
  const jobs = await import(pathToFileURL(join(directory, 'scripts', 'shared-rounds.mjs')))
  const reuse = await import(pathToFileURL(join(directory, 'scripts', 'tournament-reuse.mjs')))
  return { ...jobs, runCached: reuse.runCached }
}

async function generate(directory, db, runner, cache) {
  mkdirSync(directory)
  let prior = join(directory, 'opening.json')
  await runner.prepareRounds(prior, db)
  let reused = 0,
    simulated = 0
  for (const depth of stages) {
    const parts = join(directory, `parts-${depth}`)
    const out = join(directory, `rounds-${depth}.json`)
    if (cache) {
      const counts = await runner.runCached(0, 1, parts, db, undefined, depth, prior, cache)
      reused += counts.reused
      simulated += counts.simulated
    } else {
      await runner.runRounds(0, 1, parts, db, undefined, depth, prior)
      simulated = ((ids.length * (ids.length - 1)) / 2) * depth ** 2
    }
    await runner.mergeRounds(parts, out, db, depth, prior)
    prior = out
  }
  return { file: prior, reused, simulated }
}

export async function experiment(baseline) {
  const root = mkdtempSync(join(tmpdir(), 'pred-reuse-'))
  try {
    const file = baseline ?? (await generate(join(root, 'original'), roster, standard)).file
    const expected = hash('sha256', readFileSync(file))
    const path = join(root, 'cache.json')
    const sha256 = await createCache(file, expected, path, roster)
    const report = []
    for (const change of ['hero', 'item', 'rule']) {
      const db = structuredClone(roster)
      if (change === 'hero') db.heroStats.kira.base.health++
      if (change === 'item') db.itemStats['sky-splitter'].physicalPower++
      const runner = change === 'rule' ? await changedRules(join(root, 'rules')) : standard
      const reference = join(root, `${change}-clean`)
      const candidate = join(root, `${change}-cached`)
      const [clean, cached] = await Promise.all([
        generate(reference, db, runner),
        generate(candidate, db, runner, { path, sha256 }),
      ])
      for (const depth of stages) {
        const name = `rounds-${depth}.json`
        assert.ok(
          readFileSync(join(reference, name)).equals(readFileSync(join(candidate, name))),
          `${change} diverged at round ${depth}`,
        )
      }
      assert.equal(clean.reused, 0)
      assert.equal(cached.reused + cached.simulated, clean.simulated)
      assert(cached.simulated > 0)
      if (change === 'rule') assert.equal(cached.reused, 0)
      else assert(cached.reused > 0)
      report.push({
        change,
        clean: clean.simulated,
        reused: cached.reused,
        simulated: cached.simulated,
        identical: true,
      })
    }
    return report
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

if (import.meta.main) console.table(await experiment(process.argv[2]))
