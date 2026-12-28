import assert from 'node:assert/strict'
import test from 'node:test'
import { parseFragment } from 'parse5'
import { ratingReport } from '../build-review.js'
import { player } from '../match.js'
import { db } from '../qa/fight-fixture.js'

// Exercise the worker response independently of changes in balance or simulation outcomes.
function result() {
  const mage = {
    ...player('gadget'),
    role: 'Midlane',
    hp: 87,
    crest: 'obelisk',
    eternal: 'krix',
    minors: ['bulk', 'feeding-frenzy'],
    augment: 'blast-zone',
    items: ['orb-of-enlightenment', 'soulbinder', 'azure-core', 'spellbreaker', 'orion', 'lifebinder'],
  }
  const progression = (name, value, source = 'estimated') => ({
    duration: 37,
    rows: [{ name, source, values: ['slow result', value, 'fast result'] }],
  })
  const saved = {
    player: mage,
    items: mage.items,
    wins: 8,
    draws: 2,
    damage: 2345.8,
    healing: 508.9,
    health: 31.27,
    enemyHealth: 14.1,
    progression: progression('Obelisk', '11 souls', 'recorded'),
    synergies: [],
    counters: [],
    timing: [],
  }
  return {
    role: mage.role,
    hero: mage.hero,
    goal: 'burst',
    minute: 37,
    seconds: 13,
    trials: 12,
    enemy: { ...player('steel'), role: 'Support', hp: 72, items: db.strategy.core.tank },
    enemyId: 'steel',
    enemyRecorded: true,
    filled: ['Augment'],
    enemyFilled: ['Item 3', 'Item 6'],
    enemyProgression: progression('Overlord', '115 stacks'),
    saved,
    quick: {
      ...saved,
      items: mage.items.with(0, 'noxia'),
      player: { ...mage, items: mage.items.with(0, 'noxia') },
      wins: 7,
      draws: 1,
      damage: 2096,
      healing: 52,
      health: 41,
      enemyHealth: 18.85,
      progression: progression('Soulbinder', '7 stacks'),
    },
  }
}

function elements(node, tag) {
  return [
    ...(node.tagName === tag ? [node] : []),
    ...(node.childNodes ?? []).flatMap((child) => elements(child, tag)),
  ]
}

const text = (node) => node.value ?? node.childNodes.map(text).join('')

test('duel report keeps both result columns aligned and uses the original purchase cost of evolved items', () => {
  const data = result()
  const doc = parseFragment(ratingReport(db, data))
  const rows = elements(doc, 'tr')
    .map((row) => elements(row, 'td').map((cell) => text(cell).trim()))
    .filter((row) => row.length)
  const gold = (id) => db.items.get(id).cost
  const other = data.saved.player.items.slice(1).reduce((sum, id) => sum + gold(id), 0)
  const cost = (first) => (other + gold(first)).toLocaleString('en')
  assert.deepEqual(rows, [
    ['8/12', '7/12'],
    ['2', '1'],
    ['2,346', '2,096'],
    ['509', '52'],
    ['31.3%', '41%'],
    ['14.1%', '18.9%'],
    [cost('orb-of-growth'), cost('noxia')],
  ])
  const content = text(doc)
  for (const label of [
    'Steel',
    '37 min',
    '13s',
    'Burst damage',
    '87%',
    '72%',
    'Item 3',
    'Item 6',
    'Obelisk',
    'Blast Zone',
    'Feeding Frenzy',
    '11 souls',
    '115 stacks',
    '7 stacks',
    'recorded',
  ]) {
    assert.ok(content.includes(label), label)
  }
  assert.doesNotMatch(content, /slow result|fast result|undefined|NaN/)
})

test('rating reasons appear once and are rendered as text, even when supplied as markup', () => {
  const data = result()
  const reason = 'Use <strong>this</strong> & compare.'
  data.saved.synergies = [reason]
  data.saved.timing = [reason]
  data.saved.counters = ['Pierce armor']
  data.quick.counters = ['Shield break']
  data.enemyFilled = ['<script>opponent</script>']
  data.saved.wins = 4
  const doc = parseFragment(ratingReport(db, data))
  const content = text(doc)
  assert.equal(content.split(reason).length, 2)
  assert.ok(content.includes('Pierce armor'))
  assert.ok(content.includes('Shield break'))
  assert.ok(content.includes('<script>opponent</script>'))
  assert.equal(elements(doc, 'script').length, 0)
  assert.match(text(elements(doc, 'h3')[0]), /3/)
})

test('a tied sample matchup still identifies the opponent and gives equal estimates for both builds', () => {
  const data = result()
  data.quick = { ...data.saved }
  data.enemyRecorded = false
  data.filled = []
  data.enemyFilled = []
  data.goal = 'fit'
  const doc = parseFragment(ratingReport(db, data))
  assert.match(text(doc), /sample/i)
  assert.match(text(doc), /Hero fit/i)
  assert.match(text(elements(doc, 'h3')[0]), /same|tie|equal/i)
  const values = elements(doc, 'td').map(text)
  for (let i = 0; i < values.length; i += 2) assert.equal(values[i], values[i + 1])
})
