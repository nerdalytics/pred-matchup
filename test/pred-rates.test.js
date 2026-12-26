import assert from 'node:assert/strict'
import test from 'node:test'
import { readRates } from '../scripts/pred-rates.mjs'

const version = { id: '10', name: '2.1.1' }
const metadata = {
  version,
  versions: [version, { id: '7', name: null }, { id: '8', name: '2.0' }, { id: '9', name: '2.1' }],
}
const roster = ['first', 'second-hero']
const board = (ids = roster) => `
  <div><input type="hidden" value="10,9"><button>Current Version (2.1)</button></div>
  <div><input type="hidden" value="RANKED"><button><span>Ranked</span></button></div>
  <div><input type="hidden" value=""><button>All Ranks</button></div>
  <div><input type="hidden" name="role" value=""></div>
  <div><input type="hidden" value=""><button>No minimum matches</button></div>
  <table>
    <thead><tr><th>Hero</th><th>Matches</th><th>Winrate</th><th>Banrate</th><th>Other</th><th>Pickrate</th></tr></thead>
    <tbody>${ids
      .map(
        (id) => `<tr>
      <td><a href="/heroes/${id}"><span>Hero name</span></a></td><td>17005</td>
      <td><div style="width: 51.1234%">51.12&#37;</div><script>1</script><style></style></td>
      <td>0%</td><td>99%</td><td>17.5%</td>
    </tr>`,
      )
      .join('')}</tbody>
  </table>`

test('reads displayed percentages by column name, resolves grouped releases and keeps hero slugs', () => {
  assert.deepEqual(readRates(board(), metadata, roster), {
    patches: ['2.1', '2.1.1'],
    rows: roster.map((id) => ({ id, win: 51.12, ban: 0, pick: 17.5, matches: 17005 })),
  })
})

test('supports the first patch of a release and pred.gg hotfix suffixes', () => {
  const first = { id: 9, name: '2.1' }
  const hotfix = { id: 11, name: '2.1.1+1' }
  const one = readRates(board().replace('10,9', '9'), { ...metadata, version: first }, roster)
  assert.deepEqual(one.patches, ['2.1'])
  const extra = { version: hotfix, versions: [...metadata.versions, hotfix] }
  const grouped = readRates(board().replace('10,9', '11,9,10'), extra, roster)
  assert.deepEqual(grouped.patches, ['2.1', '2.1.1', '2.1.1+1'])
})

test('refuses stale, unknown, ambiguous or mixed release IDs and version labels', () => {
  for (const ids of ['9', '10', '10,9,8', '10,9,9', '10,9,7', '11,10,9', '']) {
    assert.throws(() => readRates(board().replace('10,9', ids), metadata, roster), /patches/)
  }
  assert.throws(() => readRates(board().replace('Current', 'Previous'), metadata, roster), /patches/)
  assert.throws(() => readRates(board().replace('value="10,9"', ''), metadata, roster), /patches/)
  const stale = { ...metadata, version: { ...version, name: '2.1.2' } }
  assert.throws(() => readRates(board(), stale, roster), /patches/)
  const ambiguous = { ...metadata, versions: [...metadata.versions, version] }
  assert.throws(() => readRates(board(), ambiguous, roster), /patches/)
})

test('requires unfiltered Ranked results, checking both the controls and their labels', () => {
  for (const [from, to] of [
    ['RANKED', 'STANDARD'],
    ['Ranked', 'Standard'],
    ['All Ranks', 'Gold'],
    ['name="role" value=""', 'name="role" value="JUNGLE"'],
    ['No minimum matches', '100 matches'],
    ['type="hidden"', 'type="text"'],
  ]) {
    assert.throws(() => readRates(board().replace(from, to), metadata, roster), /Ranked/)
  }
})

test('rejects malformed or ambiguous tables and never interprets missing data as zero', () => {
  for (const [from, to] of [
    ['<table>', '<table></table><table>'],
    [/<table>.*<\/table>/s, '<table></table>'],
    ['<th>Matches</th>', '<th>Banrate</th>'],
    ['<td>99%</td>', ''],
    ['/heroes/first', 'https://other.invalid/heroes/first'],
    ['/heroes/first', '/heroes/second-hero'],
    ['17005', '0'],
    ['17005', '12.3'],
    ['17005', '9007199254740993'],
    ['0%', ''],
    ['17.5%', '17.5'],
    ['17.5%', '100.1%'],
    ['17.5%', '-1%'],
  ]) {
    assert.throws(() => readRates(board().replace(from, to), metadata, roster), Error, to)
  }
})

test('allows small roster changes without admitting unknown IDs or incomplete snapshots', () => {
  const heroes = Array.from({ length: 10 }, (_, i) => `hero-${i}`)
  const rows = readRates(board([...heroes.slice(1), 'new-hero']), metadata, heroes).rows
  assert.deepEqual(
    rows.map(({ id }) => id),
    heroes.slice(1),
  )
  assert.throws(() => readRates(board([]), metadata, heroes), /coverage/)
  assert.throws(() => readRates(board(heroes.slice(2)), metadata, heroes), /coverage/)
  assert.throws(() => readRates(board(heroes), metadata, heroes.slice(2)), /coverage/)
})
