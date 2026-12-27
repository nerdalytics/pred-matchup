import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {catalog,newMatch,player,conflicts} from '../match.js'
import {suggestItems} from '../advice.js'
import {render,details} from '../view.js'

const data = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`,import.meta.url)))
const db = catalog(...['heroes','items','eternals','strategy','hero-stats','item-stats',
  'abilities','scaling','modifiers','timings','blessings','augments','bat','movement','mobility'].map(data))
function match() {
  const m = newMatch()
  m.view='In game'
  m.players[0]=player('murdock')
  m.players[0].items=[...db.strategy.core.marksman]
  return m
}

test('with six slots on both sides, a named swap protects penetration and previews every legal sale',()=>{
  const m=match()
  m.players[5]=player('faith')
  m.players[5].items=[...db.strategy.core.tank]
  m.active=5
  const snapshot=structuredClone(m)
  const [first]=suggestItems(db,m)
  assert.equal(first.entry.id,'tainted-rounds')
  assert.equal(first.swap.slot,5)
  assert.equal(first.swap.old.name,'Dust Devil')
  assert.match(first.reason,/Faith/)
  assert.match(render(db,m),/Swaps for Faith/)
  assert.match(render(db,{...m,active:0}),/Replace #6 · Dust Devil/)
  const dialog=details(db,m,first.entry.id,0)
  assert.equal(dialog.match(/data-buy=/g).length,6)
  assert.match(dialog,/Suggested swap[\s\S]*#6 · Dust Devil[\s\S]*Replace Dust Devil/)
  assert.match(dialog,/Lose physical penetration/)
  assert.equal(first.swaps.find(s=>s.old.id==='demolisher').recommend,false)
  assert.ok(first.swaps.every(s=>!s.reason.includes('Dust Devil') || s.old.id!=='dust-devil'))
  assert.deepEqual(m,snapshot)
  m.players[0].items[first.swap.slot]=first.entry.id
  for (const other of suggestItems(db,m)) {
    assert.notEqual(other.entry.id,'tainted-rounds')
    assert.notEqual(other.swap?.old.id,'tainted-rounds')
    assert.notEqual(other.swap?.old.id,'demolisher')
  }
})

test('six items alone do not justify selling, and later enemy purchases can change that',()=>{
  const m=match()
  assert.ok(suggestItems(db,m).every(p=>!p.swap))
  assert.match(render(db,m),/Keep your build/)
  assert.match(render(db,m),/Compare only/)
  m.players[5].items[5]='manta-scythe'
  const first=suggestItems(db,m)[0]
  assert.equal(first.entry.id,'tainted-rounds')
  assert.match(first.reason,/Manta Scythe/)
  assert.ok(first.swap)
  m.players[5].items[5]=''
  assert.ok(suggestItems(db,m).every(p=>!p.swap))
  m.players[0].items[1]='shortsword'
  assert.equal(suggestItems(db,m)[0].swap.slot,1)
  m.players[0].items[1]=''
  assert.match(details(db,m,suggestItems(db,m)[0].entry.id),/Add to your build/)
})

test('exclusive items, evolutions, duplicates and stacked Overlord survive swap planning',()=>{
  const m=match()
  m.players[5]=player('faith')
  m.players[0].items[2]='cursed-scroll'
  m.players[0].items[4]='overlord'
  m.players[0].conditions.overlord=100
  m.players[0].items[5]='orb-of-enlightenment'
  const picks=suggestItems(db,m)
  assert.ok(!picks.some(p=>p.entry.id==='orb-of-growth'))
  assert.deepEqual(picks.find(p=>p.entry.id==='cursed-ring').swaps.map(s=>s.slot),[2])
  assert.equal(details(db,m,'cursed-ring').match(/data-buy=/g).length,1)
  for(const p of picks) {
    assert.ok(!m.players[0].items.includes(p.entry.id))
    assert.ok(![4,5].includes(p.swap?.slot))
    for (const s of p.swaps) assert.equal(conflicts(db,m.players[0],p.entry,s.slot),false)
  }
  m.players[0].items=['shortsword','shortsword','shortsword','shortsword','shortsword','shortsword']
  const [pick]=suggestItems(db,m)
  assert.equal(pick.swaps.length,6)
  assert.equal(pick.swap.slot,0)
})

test('every hero has legal comparisons with ten full inventories and no recommendation loses coverage',()=>{
  const m=match()
  const heroes=[...db.heroes.values()]
  for (let i=0;i<heroes.length;i++) {
    m.players=m.players.map((_,j)=>{
      const h=heroes[(i+j)%heroes.length]
      return {...player(h.id),items:[...db.strategy.core[h.build]]}
    })
    const before=structuredClone(m)
    const picks=suggestItems(db,m)
    assert.ok(picks.length>0)
    for (const pick of picks) {
      assert.ok(Number.isFinite(pick.score))
      assert.ok(pick.swaps.length)
      for (const s of pick.swaps) {
        assert.equal(s.old.id,m.players[0].items[s.slot])
        assert.equal(conflicts(db,m.players[0],pick.entry,s.slot),false)
      }
      if (!pick.swap) continue
      assert.equal(pick.swap,pick.swaps[0])
      assert.deepEqual(pick.swap.lost,[])
      assert.ok(pick.swap.gain>0)
    }
    assert.deepEqual(m,before)
  }
})
