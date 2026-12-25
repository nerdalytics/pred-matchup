import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const { heroes, patches } = JSON.parse(readFileSync(new URL('../data/history-legacy.json', import.meta.url)))
const values = (id, version, slot, stat) => {
  const match = heroes[id].find((r) => r.version === version && r.slot === slot && r.stat === stat)
  assert.ok(match, [id, version, slot, stat].join(' · '))
  return [match.before, match.after]
}

test('early hotfixes preserve healing, scaling and the complete Muriel shield sequence', () => {
  assert.deepEqual(values('countess', '0.2.2', 'alternative', 'Healing Scaling'), ['6%', '5%'])
  assert.deepEqual(values('countess', '0.2.2', 'ultimate', 'Healing'), ['50%', '40%'])
  assert.deepEqual(values('crunch', '0.4.4', 'primary', 'Cleave'), ['80%', '50%'])
  const shields = heroes.muriel.filter(
    (r) => r.slot === 'primary' && r.stat === 'Base Shield' && ['0.4', '0.4.3', '0.4.4'].includes(r.version),
  )
  assert.deepEqual(
    shields.map((r) => r.version),
    ['0.4.4', '0.4.3', '0.4'],
  )
  assert.deepEqual(
    shields.map((r) => r.after.split('/').at(-1)),
    ['300', '330', '350'],
  )
  assert.equal(shields[0].before, shields[1].after)
  assert.equal(shields[1].before, shields[2].after)
})

test('Aurora’s launch and the technical update have separate source URLs in 0.18', () => {
  const launch = heroes.aurora.filter((r) => r.version === '0.18')
  assert.deepEqual(
    new Set(launch.map((r) => r.slot)),
    new Set(['basic', 'passive', 'primary', 'secondary', 'alternative', 'ultimate']),
  )
  assert.match(patches['0.18'].url, /early-access-patch-v0-18-technical-details$/)
  for (const row of launch) {
    assert.equal(row.source, patches['0.18'].url.replace('-technical-details', ''))
    assert.equal(row.before, null)
  }
  assert.equal(
    values('aurora', '0.18', 'alternative', 'Explosion Damage')[1],
    values('aurora', '0.18.3', 'alternative', 'Explosion Damage')[0],
  )
})

test('community records retain their own evidence and incomplete rank lists', () => {
  const phase = heroes.phase.find((r) => r.version === '0.12.2' && r.stat === 'Basic Attack Time')
  assert.equal(phase.confidence, 'community')
  assert.equal(phase.source, 'https://predecessor.wiki.gg/wiki/Phase')
  assert.deepEqual([phase.before, phase.after], ['1.4', '1.25'])
  const ranks = heroes.kira.find((r) => r.version === '0.12.2' && r.stat === 'Max Damage')
  assert.equal(ranks.before.split('/').length, 5)
  assert.equal(ranks.after.split('/').length, 4)
  assert.ok(ranks.note)
  for (const row of Object.values(heroes).flat()) {
    if (row.confidence === 'community') assert.match(row.source, /^https:\/\/predecessor\.wiki\.gg\/wiki\//)
  }
  assert.equal(
    values('muriel', '0.13.3', 'primary', 'Base Shield')[0],
    values('muriel', '0.4.4', 'primary', 'Base Shield')[1],
  )
})
