import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { discontinuities } from '../scripts/continuity.mjs'

const row = (version, stat, before, after, slot = 'general') => ({ version, stat, before, after, slot })
const history = (...rows) => ({ heroes: { sample: rows } })
const data = (file) => JSON.parse(readFileSync(new URL(`../data/${file}.json`, import.meta.url)))

test('compare versions numerically regardless of input order, never rewrite the source', () => {
  const early = history(row('1.9', 'Base Health', null, '610'), row('1.2', 'Mana', '0', '30'))
  const late = history(row('1.10.2', 'health', '620', '625'), row('1.10', 'HEALTH', '615', '620'))
  const original = structuredClone([early, late])
  const issues = discontinuities(late, early)
  assert.deepEqual(issues, discontinuities(early, late))
  assert.deepEqual([early, late], original)
  assert.equal(issues.length, 1)
  assert.deepEqual(issues[0], {
    hero: 'sample',
    slot: 'general',
    stat: 'HEALTH',
    version: '1.10',
    before: '615',
    after: '620',
    previousVersion: '1.9',
    previousSlot: 'general',
    previousStat: 'Base Health',
    previousBefore: null,
    previousAfter: '610',
    ranks: [],
    reason: 'Value mismatch',
  })
})

test('timer aliases, optional units and equivalent rank notation agree', () => {
  const rows = history(
    row('1.2', 'Base Attack Time', null, '1.10', 'basic'),
    row('1.3', 'Basic Attack Timer (BAT)', '1.1s', '1.2'),
    row('1.4', 'BaT', '1.20 seconds', '1.1'),
    row('1.1', 'Base Mana Regeneration', null, '1.0'),
    row('1.2', 'Mana Regen', '1', '1.1'),
    row('1.1', 'Attack Speed', null, '120%'),
    row('1.2', 'Base Attack Speed', '120', '125'),
    row('1.1', 'CD', null, '10/9/8s', 'ultimate'),
    row('1.2', 'Cooldown', '10s / 9s / 8s', '11/10/9', 'ultimate'),
    row('1.1', 'Cost', '80', '90 Mana', 'primary'),
    row('1.2', 'Mana Cost', '90', '80', 'primary'),
    row('1.1', 'Bonus physical power scaling', null, '10%/20%/30%', 'ultimate'),
    row('1.2', 'Bonus Physical Power Scaling', '10/20/30%', '12/22/32%', 'ultimate'),
  )
  assert.deepEqual(discontinuities(rows), [])
  const [issue] = discontinuities(rows, history(row('1.5', 'BAT', '1.2', '1.1')))
  assert.equal(issue.previousVersion, '1.4')
  assert.equal(issue.previousAfter, '1.1')
})

test('separate heroes, ranks, damage components, resources, power types and slots', () => {
  const { heroes } = history(
    row('1.1', 'Damage', null, '50', 'primary'),
    row('1.2', 'Damage', '100', '110', 'secondary'),
    row('1.3', 'Total Damage', '100', '125', 'primary'),
    row('1.4', 'Tick Damage', '20', '25', 'primary'),
    row('1.5', 'Total Physical Power Scaling', '140%', '160%', 'primary'),
    row('1.6', 'Bonus Physical Power Scaling', '120%', '140%', 'primary'),
    row('1.7', 'Scaling', '100%', '125%', 'primary'),
    row('1.8', 'Cost', null, '50 Energy', 'primary'),
    row('1.9', 'Mana Cost', '100', '90', 'primary'),
    row('1.9', 'Base Health', '650', '600'),
    row('1.10', 'Health growth', '100', '110'),
  )
  heroes.another = [row('1.10', 'Base Damage', '60', '70', 'primary')]
  assert.deepEqual(discontinuities({ heroes }), [])
})

test('keep differing ranks, units and qualified formulas visible', () => {
  const reasons = (a, b) =>
    discontinuities(
      history(row('1.1', 'Damage', null, a, 'primary'), row('1.2', 'Base damage', b, '10', 'primary')),
    )
  assert.deepEqual(reasons('10/20/30', '10/21/35')[0].ranks, [2, 3])
  assert.equal(reasons('10/20/30', '10/20')[0].reason, 'Rank count changed')
  assert.equal(reasons('10%', '10')[0].reason, 'Unit mismatch')
  assert.equal(reasons('10s', '10%')[0].reason, 'Unit mismatch')
  assert.equal(reasons('10 (+4 per Level)', '10 (+5 per Level)')[0].reason, 'Format changed')
  assert.deepEqual(reasons('10 (+4 per Level)', '10 (+4 PER LEVEL)'), [])
  assert.equal(reasons('12', null)[0].reason, 'New baseline')
})

test('duplicate observations and chained changes are distinct from incompatible results', () => {
  const chain = history(
    row('1.1', 'Armor', '18', '19'),
    row('1.2', 'Armor', '19', '23'),
    row('1.2', 'Armor', '19.0', '23'),
    row('1.2', 'Armor', '23', '25'),
    row('1.3', 'Armor', '25', '20'),
  )
  assert.deepEqual(discontinuities(chain), [])
  const results = discontinuities(
    history(
      row('1.2', 'Health', '600', '610'),
      row('1.2', 'Health', '600', '620'),
      row('1.3', 'Health', '610', '630'),
      row('1.4', 'Health', '630', '640'),
      row('1.4', 'Health', '700', '710'),
    ),
  )
  assert.equal(results.length, 2)
  assert.equal(results[0].reason, 'Ambiguous rows')
  assert.equal(results[1].reason, 'Conflicting results')
  assert.equal(results[1].previousAfter, '610')
  assert.equal(results[1].after, '620')
})

test('flag the published Faith, Buckshot and Crushing Maw discrepancies with source version IDs', () => {
  const histories = [data('history-legacy'), data('patch-history')]
  const patches = Object.assign({}, ...histories.map((h) => h.patches))
  const issues = discontinuities(...histories)
  for (const finding of issues) {
    assert.ok(patches[finding.version]?.url)
    assert.ok(patches[finding.previousVersion]?.url)
  }
  const growth = issues.find(
    (x) => x.hero === 'faith' && x.stat === 'Attack Speed Growth' && x.version === '1.19.1',
  )
  assert.equal(growth.previousVersion, '1.19')
  assert.equal(growth.previousAfter, '1.4')
  assert.equal(growth.before, '1.6')
  const shot = issues.find(
    (x) => x.hero === 'murdock' && x.slot === 'alternative' && x.version === '1.17' && x.stat === 'Damage',
  )
  assert.equal(shot.previousVersion, '1.15.3')
  assert.deepEqual(shot.ranks, [5])
  const maw = issues.find(
    (x) => x.hero === 'akeron' && x.version === '1.12' && x.reason === 'Conflicting results',
  )
  assert.equal(maw.previousVersion, '1.12')
  assert.equal(maw.previousBefore, maw.before)
  assert.deepEqual(maw.ranks, [1, 2, 3, 4, 5])
  assert.ok(!issues.some((x) => x.hero === 'gadget' && x.stat === 'Physical Armor' && x.version === '1.4'))
})

test('flag inconsistent lists in the first recorded change without treating a shared value as missing ranks', () => {
  const flags = discontinuities(
    history(row('0.1', 'Damage', '1/2/3', '3/4'), row('0.2', 'Damage', '3/4', '8')),
  )
  assert.equal(flags.length, 1)
  assert.equal(flags[0].withinRow, true)
  assert.equal(flags[0].previousAfter, '1/2/3')
  assert.equal(flags[0].after, '3/4')
})
