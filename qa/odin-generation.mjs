// Offline only. Regenerate the downloaded Actions artifacts in a temporary
// directory. Do not fetch a checkpoint, publish anything or dispatch a run.
import assert from 'node:assert/strict'
import { createHash, hash } from 'node:crypto'
import { mkdtempSync, readFileSync as read, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareEndgame } from '../endgame.js'
import { certifiedBalance, odinDuels, summarySize } from '../odin-duels.js'
import { wasmHost } from '../odin-wasm.js'
import { mergeEndgame, planEndgame, scoreEndgame } from '../scripts/endgame-tournament.mjs'
import { nativeHost } from '../scripts/odin-native.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { balanceKey } from '../tournament-balance.js'
import { fightsPerPair } from '../tournament-engine.js'
import { db } from './fight-fixture.js'
import { referenceDuel } from './odin-reference.mjs'

function prepared(dir) {
  const names = readdirSync(dir).filter((name) => name.startsWith('endgame-parent-'))
  assert.equal(names.length, 1, 'Expected a single prepared field.')
  return read(join(dir, names[0], 'prepared.json'))
}

export async function replay(archive, engine, next, observe) {
  const started = performance.now()
  assert.ok(['native', 'wasm', 'js'].includes(engine), 'Specify native, wasm or js.')
  const input = prepared(archive)
  const field = JSON.parse(input)
  const { balance, generation, groups } = field
  assert.equal(balance, await balanceKey(db, rulesVersion('.')))
  assert.equal(balance, certifiedBalance)
  const size = groups.flat().length
  const config = { mode: 'endgame', groups }
  const details = createHash('sha256')
  let pairs = 0
  function record(out) {
    const bytes = Buffer.from(out.buffer, out.byteOffset, fightsPerPair * summarySize * 8)
    details.update(bytes)
    observe?.(pairs, bytes)
    pairs++
  }
  async function scorer() {
    if (engine === 'js') return referenceDuel(db, config, record)
    const host =
      engine === 'native'
        ? nativeHost()
        : wasmHost(await WebAssembly.compile(read('reports/odin/duels.wasm')), size)
    assert.ok(host)
    return odinDuels(
      db,
      config,
      {
        ...host,
        run(...args) {
          const out = host.run(...args)
          assert.ok(out, `Failed duel at pair ${pairs}`)
          record(out)
          return out
        },
      },
      size,
    )
  }
  const duel = await scorer()
  // Use the production scheduler, score packing, selection, leader checks
  // and serializer. Never use the archive as a source of new scores.
  const pool = () => ({
    configure(config) {
      assert.equal(config.mode, 'endgame')
      assert.deepEqual(config.groups, groups)
    },
    score(tasks) {
      return tasks.map((task) => {
        const result = duel(...task)
        assert.ok(result, `Unsupported duel ${task}`)
        return result
      })
    },
    close() {},
  })
  const temp = mkdtempSync(join(tmpdir(), 'duels-'))
  try {
    const plan = planEndgame(field, temp)
    assert.equal(plan.digest, hash('sha256', input))
    const scoring = join(temp, 'scoring.json')
    assert.ok(read(scoring).equals(read(join(archive, 'endgame-scoring', 'scoring.json'))))
    for (const id of JSON.parse(plan.shards)) {
      await scoreEndgame(db, balance, scoring, id, join(temp, 'parts'), pool)
      const part = `part-${id}.json`
      assert.ok(read(join(temp, 'parts', part)).equals(read(join(archive, `block-${id}`, part))), part)
      console.log(`G${generation} ${engine} · matched ${part} · ${pairs.toLocaleString('en')} pairs`)
    }
    assert.equal(pairs * fightsPerPair, plan.fights)
    const result = await mergeEndgame(db, balance, temp, plan.digest, pool)
    const output = read(join(temp, 'endgame.json'))
    assert.ok(output.equals(read(join(archive, 'endgame', 'endgame.json'))), 'Checkpoint differs')
    if (next) {
      const expected = prepared(next)
      const following = prepareEndgame(db, balance, result)
      assert.ok(Buffer.from(JSON.stringify(following)).equals(expected), 'Next field differs')
    }
    return {
      engine,
      generation,
      heroes: groups.length,
      main: plan.fights,
      confirmations: pairs * fightsPerPair - plan.fights,
      checkpoint: hash('sha256', output),
      nextFieldChecked: Boolean(next),
      details: details.digest('hex'),
      seconds: (performance.now() - started) / 1000,
    }
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
if (import.meta.main) console.log(await replay(...process.argv.slice(2)))
