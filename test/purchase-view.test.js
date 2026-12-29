import assert from 'node:assert/strict'
import test from 'node:test'
import { previewPlan } from '../build-view.js'
import { newMatch, player } from '../match.js'
import { purchasePanel } from '../purchase-view.js'
import { db } from '../qa/fight-fixture.js'
import { art } from '../ui.js'

test('one collapsed panel shows the actual order, duplicate payments and the largest component', () => {
  const html = purchasePanel(db, ['oblivion-crown', 'imperator'])
  assert.match(html, /^<details class="purchase-costs">/)
  assert.equal(html.match(/<summary>/g).length, 1)
  assert.match(html, /Purchase costs · Start at 1,150 gold/)
  assert.match(html, /1 · Oblivion Crown[\s\S]*3,450 gold[\s\S]*Start 1,150 · Finish fee 1,150/)
  assert.match(html, /2 × Potent Staff · 1,150 gold each/)
  assert.equal(html.match(/Potent Staff/g).length, 1)
  assert.match(html, /2 · Imperator[\s\S]*3,400 gold[\s\S]*Start 350 \(Shortsword\) · Finish fee 950/)
  assert.match(html, /Greatsword · 1,200 gold/)
  assert.ok(html.includes(art(db.items.get('greatsword'), 'item')))
})

test('the opening choices include all distinct cheapest parts even if the recipe starts with a costly one', () => {
  const html = purchasePanel(db, ['dust-devil', 'lightning-hawk'])
  assert.match(html, /Start at 350 gold/)
  assert.match(html, /Start 350 \(Longbow\)/)
  assert.match(html, /Start 350 \(Shortsword or Longbow\)/)
  assert.match(html, /class="tip">Cheaper starts/)
})

test('the current preview preserves slot numbers and excludes recorded purchases', () => {
  const match = newMatch()
  const original = player('grim-exe')
  match.players[0] = original
  original.items[0] = 'imperator'
  const plan = { player: { ...original, items: ['imperator', 'lightning-hawk'] }, reasons: {} }
  const preview = { ...plan, player: { ...original, items: ['imperator', 'dust-devil'] } }
  const html = previewPlan(db, { match, seat: 0 }, plan, original, false, 'fit', preview)
  const panel = html.match(/<details class="purchase-costs">[\s\S]*?<\/details>/)?.[0]
  assert.match(panel, /Purchase costs · Open slots/)
  assert.match(panel, /Full prices before credit/)
  assert.match(panel, /2 · Dust Devil/)
  assert.doesNotMatch(panel, /Imperator|Lightning Hawk/)
  assert.equal(purchasePanel(db, ['imperator', 'missing', 'shortsword', ''], original.items), '')
})

test('the largest payment can be an intermediate upgrade fee', () => {
  const fixture = {
    items: new Map([
      ['leaf', { name: 'Leaf', cost: 350 }],
      ['mid', { name: '<Middle>', cost: 1500 }],
      ['target', { name: 'Target', cost: 1750 }],
    ]),
    recipes: {
      leaf: { tier: 1, parts: [], fee: 0 },
      mid: { tier: 2, parts: ['leaf'], fee: 1150 },
      target: { tier: 3, parts: ['mid'], fee: 250 },
    },
  }
  const html = purchasePanel(fixture, ['target'])
  assert.match(html, /&lt;Middle&gt; upgrade fee · 1,150 gold/)
  assert.match(html, /Start 350 \(Leaf\) · Finish fee 250/)
})
