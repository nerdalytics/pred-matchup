import assert from 'node:assert/strict'
import test from 'node:test'
import { originalDigests, originalOpening, originalRelease } from '../scripts/original-rounds.mjs'
import { stageRounds } from '../scripts/publish-rounds.mjs'
import { extensionTag, lookup, releaseTags } from '../scripts/tournament-releases.mjs'
import { previous, stacking } from '../tournament-update.js'

const base = releaseTags(previous).rounds.fallback
const tags = releaseTags(stacking)
const chain = [base, extensionTag(originalDigests[40], 50), extensionTag(originalDigests[50], 60)]

function github(assets) {
  return (program, args) => {
    if (program === 'git') return 'scripts/shared-rounds.mjs\0'
    assert.equal(program, 'gh')
    const tag = args.at(-1).split('/').at(-1)
    if (!assets.has(tag)) throw Object.assign(new Error('missing'), { status: 1, stdout: 'HTTP/2 404\n' })
    const asset = { name: 'shared-rounds.json', state: 'uploaded', size: 100, digest: assets.get(tag) }
    return `HTTP/2 200 OK\n\n${JSON.stringify({ tag_name: tag, draft: false, assets: [asset] })}`
  }
}

test('only the exact previous 40/50/60 chain seeds a new shared campaign', () => {
  const releases = new Map(chain.map((tag, i) => [tag, `sha256:${originalDigests[40 + i * 10]}`]))
  const source = github(releases)
  assert.deepEqual(lookup(tags, false, source), {
    rankings_mode: 'generate',
    rankings_tag: tags.rankings.tag,
    rounds_mode: 'reuse',
    rounds_tag: base,
  })
  assert.equal(lookup(tags, true, source).rounds_mode, 'skip')
  assert.equal(lookup(releaseTags('other'), false, source).rounds_mode, 'generate')
  assert.equal(lookup(releaseTags(stacking, undefined, 40, 30), false, source).rounds_mode, 'generate')
  for (const tag of chain) {
    const changed = new Map(releases)
    changed.delete(tag)
    assert.equal(lookup(tags, false, github(changed)).rounds_mode, 'generate')
    changed.set(tag, `sha256:${'0'.repeat(64)}`)
    assert.equal(lookup(tags, false, github(changed)).rounds_mode, 'generate')
  }
  releases.set(tags.rounds.tag, `sha256:${'a'.repeat(64)}`)
  assert.equal(lookup(tags, false, source).rounds_tag, tags.rounds.tag)
})

test('changing the release bytes, source balance, destination balance or depth prevents migration', () => {
  const file = { mode: 'all', seconds: 20, complete: false, balance: previous }
  for (const depth of [40, 50, 60]) {
    const key = originalDigests[depth]
    assert.equal(originalRelease(file, key, depth, stacking), true)
    assert.equal(originalRelease(file, key, depth + 10, stacking), false)
    assert.equal(originalRelease(file, key, depth, 'different'), false)
    assert.equal(originalRelease({ balance: 'different' }, key, depth, stacking), false)
    assert.equal(originalRelease(file, 'a'.repeat(64), depth, stacking), false)
  }
  assert.throws(() => stageRounds(file, undefined, undefined, stacking), /Balance/)
  assert.throws(
    () => stageRounds(Buffer.from(JSON.stringify(file)), undefined, undefined, stacking),
    /Balance/,
  )
})

test('reusing the opening preserves the original item slots and hero order before replay', () => {
  const heroes = new Map([
    ['grim-exe', {}],
    ['kira', {}],
  ])
  const items = ['scattershot', 'ruination', 'tainted-rounds', 'equinox', 'imperator', 'manta-scythe']
  const builds = Array.from({ length: 80 }, (_, i) => [
    i % 2 ? 'kira' : 'grim-exe',
    'Carry',
    items,
    'eviscerator',
    'krix',
    ['bulk', 'cannibalism'],
    'reboot-exe',
    `Entry ${i}`,
  ])
  const field = originalOpening({ heroes }, { builds })
  assert.deepEqual(Object.keys(field[0][8]), ['player', 'name'])
  assert.deepEqual(Object.keys(field[0][9]), ['name', 'player'])
  assert.deepEqual(field[0][39].player.items, items)
  assert.equal(field[1][39].name, 'Entry 79')
  assert.throws(() => originalOpening({ heroes }, { builds: builds.toReversed() }), /roster/)
})
