import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {catalog,newMatch,player,conflicts} from '../match.js'
import {render} from '../view.js'
import { attackRate, buildStats } from '../stats.js'
import {records} from '../history.js'
import {movementStats,travelRows} from '../movement.js'
import {abilityChanges} from '../ability-view.js'
import { format, preview } from '../stats-view.js'

const data = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`,import.meta.url)))
const db = catalog(...['heroes','items','eternals','strategy','hero-stats','item-stats',
  'abilities','scaling','modifiers','timings','blessings','augments','bat','movement','mobility'].map(data))

test('every hero displays sourced attack timing and movement, including Blink',()=>{
  const m=newMatch()
  m.view='Heroes'
  assert.equal(Object.keys(db.bat.heroes).length,db.heroes.size)
  for(const id of db.heroes.keys()) {
    const p=player(id)
    m.trial=p
    const timer=db.bat.heroes[id]
    assert.equal(timer.value,db.heroStats[id].base.basicAttackTime,id)
    assert.ok(timer.value>0)
    assert.match(timer.source,/^https:\/\//)
    const rows=movementStats(db,p)
    assert.equal(rows.get('Jump height').value,'Unverified')
    assert.equal(rows.get('Jump velocity').value,1000)
    assert.equal(rows.get('Gravity').value,2.8)
    if(id!=='phase') {
      assert.equal(rows.get('Blink distance').value,700)
      assert.equal(rows.get('Blink cooldown').value,300)
    }
    const html=render(db,m)
    assert.match(html,/Movement &amp; Blink<\/h2>/)
    assert.match(html,/data-movement="Blink distance"/)
    assert.match(html,/BAT · Basic attack timer/)
    assert.match(html,/data-stat="attackRate"/)
    assert.doesNotMatch(html,/undefined|NaN|Infinity|&amp;amp;/,id)
    assert.ok(html.includes(timer.source),id)
  }
})

test('ability distances and effects refer to valid abilities, augments, gear and sources',()=>{
  for (const [id,rows] of Object.entries(db.mobility)) {
    assert.ok(db.heroes.has(id))
    for (const row of rows) {
      if (row.slot) assert.ok(db.abilities[id][row.slot],`${id} ${row.slot}`)
      if (row.augment) assert.ok(db.augments[id].some(a=>a.id===row.augment))
    }
  }
  for(const effect of db.movement.effects) {
    for(const id of effect.heroes??[]) assert.ok(db.heroes.has(id))
    if(effect.when==='augment') assert.ok(effect.heroes.every(id=>db.augments[id].some(a=>a.id===effect.id)))
    else assert.ok(db.items.has(effect.id))
  }
  for(const row of [...db.movement.blink,...db.movement.common,...Object.values(db.movement.heroes).flat(),
    ...db.movement.effects.flatMap(e=>e.rows),...Object.values(db.mobility).flat()]) {
    assert.match(row.source,/^https:\/\//,row.label)
    assert.equal(typeof row.unit,'string')
    assert.ok(row.label && row.value!=null)
  }
})

test('Murdock gains attacks per second from speed, without changing BAT',()=>{
  const p=player('murdock')
  const rows=preview(db,p,0,'tainted-rounds')
  assert.ok(!rows.some(r=>r.key==='basicAttackTime'))
  const rate=rows.find(r=>r.key==='attackRate')
  assert.equal(rate.from,1.2/1.45)
  assert.equal(rate.to,1.5/1.45)
  assert.equal(format('attackRate',rate.from),'0.828')
  assert.equal(format('basicAttackTime',1/rate.to),'0.967s')
  const fast={attackSpeed:800,basicAttackTime:1.45}
  assert.equal(attackRate(p,fast),3)
  assert.equal(attackRate(p,fast,true),4)
})

test('Grux, Revenant, Legion and Eden use the applicable timers and stance rules',()=>{
  const total=p=>buildStats(db,p).total
  assert.equal(total(player('grux')).basicAttackTime,1.1)
  const rev=player('revenant')
  rev.level=18
  rev.items[0]='tainted-rounds'
  assert.equal(format('basicAttackTime',total(rev).basicAttackTime),'0.848s')
  assert.ok(Math.abs(total(rev).attackRate-1/.848)<1e-10)
  const legion=player('legion')
  assert.equal(total(legion).attackRate,5)
  legion.augment='heavy-caliber'
  assert.equal(total(legion).basicAttackTime,.75)
  assert.equal(total(legion).attackRate,1/.75)
  const eden=player('eden')
  assert.equal(total(eden).attackRate,8)
  eden.conditions.melee=1
  assert.ok(!('attackRate' in total(eden)))
})

test('BAT finds names used across patches and skips unrelated words such as combat',()=>{
  for(const file of ['history-legacy','patch-history']) {
    const history=data(file)
    for(const id of db.heroes.keys()) {
      const results=records(history,id,'all','BAT')
      assert.doesNotMatch(results,/combat|battering/i)
      for(const query of ['BaT','Base attack time','basic attack timer']) {
        assert.equal(records(history,id,'all',query),results,`${id} ${query}`)
      }
    }
  }
  assert.match(records(data('history-legacy'),'grux','general','bat 1.11.2'),/1\.2 → <b>1\.1/)
  assert.match(records(data('patch-history'),'faith','general','Basic Attack Time'),/1\.45/)
})

test('Blink overrides distinguish cooldown, lockout and unverified distances',()=>{
  const p=player('grux')
  const value=key=>movementStats(db,p).get(key).value
  p.augment='chieftains-blink'
  assert.equal(value('Blink cooldown'),195)
  const preview=abilityChanges(db,p,0,'warp-stream')
  assert.match(preview,/195s → 120s/)
  assert.match(preview,/700 units → Unverified/)
  assert.equal(value('Blink cooldown'),195)
  p.items[0]='warp-stream'
  assert.equal(value('Blink cooldown'),120)
  assert.equal(value('Tele-Blink damage lockout'),2)
  assert.equal(value('Blink distance'),'Unverified')
  const phase=player('phase')
  assert.ok(conflicts(db,phase,db.items.get('warp-stream')))
  assert.equal(movementStats(db,phase).get('Blink cooldown').value,60)
  assert.equal(movementStats(db,phase).get('Blink distance').value,'Unverified')
})

test('dash and teleport distances follow ability rank and jump bonuses honor requirements',()=>{
  for (const [id,values] of [['kira',[475,525,575,625,675]],['gideon',[800,875,950,1025,1100]]]) {
    const p=player(id)
    for(const [index,n] of values.entries()) {
      p.ranks.secondary=index+1
      assert.equal(travelRows(db,p).find(r=>r.slot==='secondary').value,n)
    }
  }
  const jump=travelRows(db,player('wraith'))[0]
  assert.equal(jump.value,250)
  assert.equal(jump.unit,'%')
  const gadget=player('gadget')
  assert.deepEqual(travelRows(db,gadget),[])
  gadget.augment='eureka'
  gadget.conditions.fda=499
  assert.equal(travelRows(db,gadget)[0].value,'Locked')
  gadget.conditions.fda=500
  assert.equal(travelRows(db,gadget)[0].value,65)
  assert.match(abilityChanges(db,gadget,'crest','time-flux-band'),/return delay.*4s/)
  assert.match(abilityChanges(db,gadget,'crest','pacifier'),/Pacifier dash distance.*Unverified/)
  assert.match(abilityChanges(db,gadget,0,'gaia-greaves'),/Unburden jump bonus.*50%/)
})
