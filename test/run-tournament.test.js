import assert from 'node:assert/strict'
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { db as roster } from '../qa/fight-fixture.js'
import { runTournament } from '../scripts/run-tournament.mjs'

const db = {
  ...roster,
  heroes: new Map(['murdock', 'kira', 'grux'].map((hero) => [hero, roster.heroes.get(hero)])),
}
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'pred-tournament-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const out = join(dir, 'results.json')
  const log = []
  const run = (args, settings) =>
    runTournament(['--out', out, ...args], { db, log: (value) => log.push(value), ...settings })
  return { out, run, log }
}

test('the CLI previews a bounded run unless --run is explicit, and refuses unsafe settings', async (t) => {
  const { out, run, log } = setup(t)
  await run(['--help'])
  assert.match(log[0], /Ctrl\+C/)
  await run([])
  assert.match(log.at(-2), /3 pairings · 18 fights · 0 done/)
  assert.match(log.at(-1), /Preview only/)
  assert.ok(!existsSync(out) && !existsSync(`${out}.sqlite`))
  await assert.rejects(run(['--mode', 'all']), /rounds/)
  await assert.rejects(run(['--rounds', '1']), /only applies/)
  await assert.rejects(run(['--mode', 'unknown']), /Choose --mode/)
  await assert.rejects(run(['--seconds', '61']), /Choose --seconds/)
  await assert.rejects(run(['--resume']), /Missing checkpoint/)
  await assert.rejects(run(['--out', 'bad.txt']), /FILE.json/)
})

test('all-mode previews allow packed prefixes within both the pairing and build caps', async (t) => {
  const { run, log } = setup(t)
  const preview = (rounds) => run(['--mode', 'all', '--rounds', String(rounds)])
  await preview(1001)
  assert.match(log.at(-2), /3006003 pairings · 18036018 fights/)
  await preview(2000)
  assert.match(log.at(-2), /12000000 pairings · 72000000 fights/)
  await assert.rejects(preview(2001), /6000 builds/)
  await assert.rejects(preview(2310), /16000000 pairings/)
})

test('cancellation while preparing heroes leaves no checkpoint or results', async (t) => {
  const { out, run, log } = setup(t)
  const controller = new AbortController()
  await run(['--run'], {
    signal: controller.signal,
    log: (value) => {
      log.push(value)
      if (value.includes('Preparing builds')) setImmediate(() => controller.abort())
    },
  })
  assert.match(log.at(-1), /Preparation cancelled/)
  assert.ok(!existsSync(out) && !existsSync(`${out}.sqlite`))
})

test('fit exports exactly the six outcomes per pairing and never overwrites a result', async (t) => {
  const { out, run } = setup(t)
  await run(['--run', '--seconds', '5'])
  const file = JSON.parse(readFileSync(out, 'utf8'))
  assert.equal(file.complete, true)
  assert.equal(file.mode, 'fit')
  assert.equal(file.seconds, 5)
  assert.equal(file.pairs.length, 3)
  assert.equal(file.builds.length, 3)
  assert.ok(!existsSync(`${out}.sqlite`))
  writeFileSync(out, 'keep')
  await assert.rejects(run(['--run']), /Output exists/)
  assert.equal(readFileSync(out, 'utf8'), 'keep')
})

test('a stopped stream resumes without losing or repeating any matchups and checks the balance', async (t) => {
  const { out, run, log } = setup(t)
  const controller = new AbortController()
  const args = ['--workers', '2', '--mode', 'all', '--rounds', '2', '--seconds', '5', '--run']
  await run(args, {
    signal: controller.signal,
    log: (value) => {
      log.push(value)
      if (value.includes('12 pairings ·')) setImmediate(() => controller.abort())
    },
  })
  assert.match(log.at(-1), /Paused at 8 pairings/)
  assert.ok(!existsSync(out))
  assert.ok(existsSync(`${out}.sqlite`))
  await assert.rejects(run(args), /Checkpoint exists/)
  await assert.rejects(run(['--resume', '--seconds', '10']), /settings differ/)
  await assert.rejects(run(['--resume'], { db: { ...db, heroStats: {} } }), /Balance or simulation changed/)
  await run(['--resume', '--run'])
  assert.ok(log.some((s) => s.includes('72 fights · 8 done')))
  const resumed = JSON.parse(readFileSync(out, 'utf8'))
  assert.equal(resumed.complete, false)
  assert.equal(resumed.pairs.length, 12)
  assert.equal(resumed.builds.length, 6)
  assert.ok(!existsSync(`${out}.sqlite`))
  const fresh = setup(t)
  await fresh.run(args)
  assert.deepEqual(resumed, JSON.parse(readFileSync(fresh.out, 'utf8')))
})

test('resume refuses a checkpoint with missing pairings', async (t) => {
  const { out, run } = setup(t)
  const controller = new AbortController()
  await run(['--run'], {
    signal: controller.signal,
    log: (value) => {
      if (value.includes('pairings ·')) controller.abort()
    },
  })
  const checkpoint = new DatabaseSync(`${out}.sqlite`)
  checkpoint.exec('UPDATE run SET done = 1')
  checkpoint.close()
  await assert.rejects(run(['--resume', '--run']), /Incomplete checkpoint/)
  assert.ok(!existsSync(out))
})

test('the CLI defaults to all directed Counter matchups and skips self matches', async (t) => {
  const { run, log, out } = setup(t)
  const args = ['--mode', 'evolution', '--workers', '2', '--generations', '2']
  await run([...args, '--goal', 'all'])
  assert.match(log.at(-3), /^27 ranking searches · 6 Counter matchups · all opponents$/)
  assert.match(log.at(-1), /Preview only/)
  await run([...args, '--goal', 'opponent', '--hero', 'kira'])
  assert.match(log.at(-3), /^18 ranking searches · 2 Counter matchups · all opponents$/)
  assert.ok(!existsSync(out) && !existsSync(`${out}.sqlite`))
})

test('Counter resumes from stored ranking winners with different workers and reproduces the serial export', async (t) => {
  const args = [
    '--mode',
    'evolution',
    '--hero',
    'kira',
    '--role',
    'Offlane',
    '--goal',
    'opponent',
    '--opponent',
    'grux',
    '--generations',
    '2',
    '--seconds',
    '5',
  ]
  const paused = setup(t)
  const controller = new AbortController()
  await paused.run([...args, '--workers', '2', '--run'], {
    signal: controller.signal,
    log: (message) => {
      paused.log.push(message)
      if (message.includes('Opponent builds saved')) controller.abort()
    },
  })
  assert.match(paused.log[0], /Using 2 workers/)
  assert.ok(paused.log.includes('9 ranking searches · 1 Counter matchup · grux'))
  assert.match(paused.log.at(-1), /Paused at [1-9]\d* evaluations/)
  const broken = setup(t)
  copyFileSync(`${paused.out}.sqlite`, `${broken.out}.sqlite`)
  const dbCopy = new DatabaseSync(`${broken.out}.sqlite`)
  try {
    const progress = JSON.parse(dbCopy.prepare('SELECT progress FROM run').get().progress)
    assert.equal(progress.rows, 0)
    assert.ok(progress.discoveries > 0)
    dbCopy.exec('DELETE FROM rankings')
  } finally {
    dbCopy.close()
  }
  await assert.rejects(broken.run(['--resume']), /Incomplete checkpoint/)
  await assert.rejects(paused.run(['--resume', '--opponent', 'murdock']), /differ/)
  await assert.rejects(paused.run(['--resume', '--role', 'Carry']), /differ/)
  await paused.run(['--resume', '--workers', '1', '--run'])
  const fresh = setup(t)
  await fresh.run([...args, '--workers', '1', '--run'])
  const data = readFileSync(paused.out, 'utf8')
  assert.equal(data, readFileSync(fresh.out, 'utf8'))
  const result = JSON.parse(data)
  assert.ok(result.complete)
  assert.equal(result.rows.length, 3)
  for (const row of result.rows) {
    assert.equal(row.player.hero, 'kira')
    assert.equal(row.player.role, 'Offlane')
    assert.deepEqual(row.opponents, [['grux', row.score]])
    assert.ok(row.counterScores.length > 0)
    assert.equal(row.score, row.counterScores.reduce((a, b) => a + b) / row.counterScores.length)
  }
  assert.ok(!existsSync(`${paused.out}.sqlite`))
})

test('the runner rejects ambiguous ranking settings and invalid worker counts before preparing builds', async (t) => {
  const { run } = setup(t)
  await assert.rejects(run(['--workers', '0']), /workers/)
  await assert.rejects(run(['--workers', '1.5']), /workers/)
  await assert.rejects(run(['--goal', 'opponent']), /only apply/)
  await assert.rejects(run(['--mode', 'evolution', '--goal', 'overall', '--opponent', 'kira']), /opponent/)
  await assert.rejects(run(['--mode', 'evolution', '--goal', 'opponent', '--opponent', '']), /opponent/)
  await assert.rejects(run(['--mode', 'evolution', '--generations', '21']), /generations/)
})

test('a CLI export can seed a fresh run without replaying duels or changing the result', async (t) => {
  const first = setup(t)
  const next = setup(t)
  const args = ['--run', '--seconds', '5', '--workers', '1']
  await first.run(args)
  const reuse = ['--reuse', first.out]
  await assert.rejects(next.run([...args, ...reuse, '--mode', 'evolution']), /Duel reuse/)
  await assert.rejects(next.run([...args, ...reuse, '--seconds', '6']), /duration/)
  await next.run([...args, ...reuse])
  assert.ok(next.log.includes('Reused 3 published pairings.'))
  assert.equal(readFileSync(first.out, 'utf8'), readFileSync(next.out, 'utf8'))
})
