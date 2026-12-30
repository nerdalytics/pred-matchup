import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {catalog,newMatch,player,restore} from '../match.js'
import {against} from '../targets-view.js'
import {armorEstimate} from '../targets.js'
import {calculate} from '../scaling.js'
import { buildStats, replaced } from '../stats.js'
import {render,results,picker} from '../view.js'
import {assembly} from '../recipes.js'
import {shopFor,rememberShop,sortedPicks} from '../shop.js'
import { preview } from '../stats-view.js'

const data = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`,import.meta.url)))
const db = catalog(...['heroes','items','eternals','strategy','hero-stats','item-stats',
  'abilities','scaling','modifiers','timings','blessings','augments','bat','movement','mobility','recipes'].map(data))
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8, `${x} expected ${y}`)

test('Wraith follows the highest real max HP including draft choices and updates when builds change',()=>{
  const m=newMatch()
  m.view='Heroes'
  m.players[0]=player('wraith')
  m.players[5]=player('grux')
  const z=player('zarus')
  m.players[6]=z
  Object.assign(z,{eternal:'krix',minors:['bulk','cannibalism'],crest:'saphirs-mantle',
    augment:'the-ascended',conditions:{krixHits:10,takedowns:3,'augment-zarus-the-ascended':12}})
  z.items[0]='stonewall'
  const hp=(690+180+275+50+75+60)*1.032
  const p=against(db,m,0)
  near(p.targetMax,hp)
  assert.equal(p.target.hero.id,'zarus')
  near(calculate(db,p).find(r=>r.label==='Mark detonation').value,hp*.055)
  assert.doesNotMatch(render(db,m),/data-scenario="targetMax"/)
  assert.equal(m.players[0].targetMax,2000)
  assert.equal(against(db,m,6).target.hero.id,'wraith')
  near(against(db,m,'trial').targetMax,hp)
  m.players[5].level=18
  assert.equal(against(db,m,0).target.hero.id,'grux')
  m.players[0].opponent='zarus'
  near(against(db,m,0).targetMax,hp)
  m.players[0].peak=true
  assert.equal(against(db,m,0).target.player.level,18)
  assert.equal(z.level,1)
  assert.deepEqual(restore(db,m),m)
  m.players[6]=player()
  assert.equal(against(db,m,0).target.hero.id,'grux')
  m.players[0].opponent='manual'
  assert.match(render(db,m),/data-scenario="targetMax"/)
  assert.equal(against(db,m,0).targetMax,2000)
})

test('temporary health and permanent stacks are independent of gear order and shield size',()=>{
  const p=player('sevarog')
  p.conditions.souls=160
  p.items[0]='overlord'
  p.conditions.overlord=100
  p.crest='saphirs-mantle'
  p.conditions.saphirHealth=40
  const expected=640+970+275+225+180+40
  near(buildStats(db,p).total.health,expected)
  p.conditions.saphir=1
  near(buildStats(db,p).total.health,expected*1.1)
  const steel=player('steel')
  steel.items[0]='stonewall'
  const {base,total}=buildStats(db,steel)
  near(total.magicalArmor-base.magicalArmor,7)
  near(total.physicalArmor-base.physicalArmor,70)
  near(total.health-base.health,275)
})

test('damage estimates retain one opponent and honor armor conversion, shred and bypass',()=>{
  const m=newMatch()
  m.players[0]=player('murdock')
  m.players[5]=player('steel')
  m.players[5].items[0]='stonewall'
  const p=against(db,m,0)
  const raw=calculate(db,p)
  near(raw.find(r=>r.label==='Sniper shot').vs.ratio,1)
  near(raw.find(r=>r.label==='Trap').vs.ratio,100/(100+p.target.total.magicalArmor))
  const b=player('boris')
  b.augment='savage-shred'
  b.conditions['augment-boris-savage-shred-active']=1
  b.items[0]='the-perforator'
  const result=armorEstimate({...b,target:p.target},buildStats(db,b),{kind:'physical',slot:'primary'})
  near(result.armor,p.target.total.physicalArmor*.65*.7-(db.itemStats['the-perforator'].physicalPenetration??0))
  const a=player('wraith')
  a.augment='mystic-marksman'
  assert.equal(calculate(db,a).find(r=>r.label==='Shot').kind,'magical')
})

test('shop sorting and filters apply to the entire catalogue, crests and recommendations',()=>{
  const m=newMatch()
  const list=(shop,type='item',filter='All',query='')=>{
    const html=results(db,m,{type,seat:0,slot:type==='item'?0:undefined},query,filter,shop)
    return [...html.matchAll(/data-value="([^"]+)"/g)].map(([,id])=>db.items.get(id))
  }
  for(const order of ['low','high','az','za']){
    const items=list({order})
    assert.equal(items.length,219)
    if(order==='low'||order==='high') {
      assert.ok(items.slice(-3).every(i=>i.evolvesFrom))
      items.splice(-3)
    }
    for (let i=1;i<items.length;i++){
      const delta=items[i-1].cost-items[i].cost
      const names=items[i-1].name.localeCompare(items[i].name,'en',{sensitivity:'base'})
      assert.ok(({low:delta<=0,high:delta>=0,az:names<=0,za:names>=0})[order])
    }
  }
  const health=list({build:'tank',bonus:'health'},'item','Tier 3')
  assert.ok(health.some(i=>i.id==='stonewall'))
  assert.ok(health.every(i=>db.itemStats[i.id].health && i.builds.includes('tank') && i.tier==='complete'))
  assert.ok(list({bonus:'tag-antiheal'},'item','All','tainted').every(i=>i.tags.includes('antiheal')))
  assert.ok(list({bonus:'health'},'crest').some(i=>i.id==='titan-crest'))
  const picks=health.map((entry,i)=>({entry,kind:i%2?'Core':'Counter'}))
  const counters=sortedPicks(db,picks,{kind:'Counter',order:'low'})
  assert.ok(counters.length>1)
  assert.ok(counters.every((p,i)=>p.kind==='Counter' && (!i||p.entry.cost>=counters[i-1].entry.cost)))
})

test('haste filters and exact stat searches include permanent passives and exclude refunds',()=>{
  const m=newMatch()
  const ids=(bonus,query='')=>{
    const html=results(db,m,{type:'item',seat:0,slot:0},query,'Tier 3',{bonus})
    return [...html.matchAll(/data-value="([^"]+)"/g)].map(([,id])=>id)
  }
  const ultimate=['elysia','necrosis','spear-of-desolation','tyranny','warp-stream']
  assert.deepEqual(ids('ultimateHaste'),ultimate)
  assert.deepEqual(ids('','Ultimate Haste'),ultimate)
  const regular=ids('abilityHaste')
  assert.deepEqual(ids('','Ability haste'),regular)
  assert.ok(regular.includes('orion') && !regular.includes('necrosis'))
  assert.deepEqual(ids('abilityHaste','ultimate haste'),['spear-of-desolation','tyranny','warp-stream'])
  assert.ok(ids('','refund').includes('astral-catalyst'))
  const picks=[...db.items.values()].map(entry=>({entry,kind:'Core'}))
  assert.deepEqual(sortedPicks(db,picks,{bonus:'ultimateHaste',order:'az'}).map(({entry})=>entry.id),ultimate)
})

test('Iggy and Yurei have packaged WebP portraits',()=>{
  for (const id of ['iggy-scorch','yurei']) {
    const src=db.heroes.get(id).image
    assert.equal(src,`./assets/${id}.webp`)
    const bytes=readFileSync(new URL(`../${src}`,import.meta.url))
    assert.equal(bytes.toString('ascii',8,12),'WEBP')
  }
})

test('item previews and mark damage follow the power ratio and the selected opponent',()=>{
  const m=newMatch()
  m.players[0]=player('wraith')
  m.players[5]=player('grux')
  const z=player('zarus')
  m.players[6]=z
  Object.assign(z,{eternal:'krix',minors:['bulk','cannibalism'],augment:'the-ascended',
    conditions:{'augment-zarus-the-ascended':12}})
  z.items[0]='stonewall'
  const mark=()=>calculate(db,against(db,m,0)).find(r=>r.label==='Mark detonation')
  near(mark().value,1057.8*.055)
  const blade=()=>results(db,m,{type:'item',seat:0,slot:0},'plasma blade','All')
  assert.match(blade(),/Mark detonation[^+]+\+7\.14/)
  m.players[0].items[0]='plasma-blade'
  near(mark().value,1057.8*.06175)
  m.players[0].opponent='grux'
  const other=buildStats(db,m.players[5]).total.health
  near(mark().value,other*.06175)
  m.players[0].items[0]=''
  assert.ok(blade().includes(`+${(other*.00675).toFixed(2)}`))
  const k=player('kallari')
  k.targetHp=50
  k.items[0]='plasma-blade'
  near(calculate(db,k).find(r=>r.label==='Death Mark').value,15+1000*.077)
  const mori=player('morigesh')
  mori.items[0]='golems-gift'
  near(calculate(db,mori).find(r=>r.label?.startsWith('Pestilence')).value,2000*.0019)
})

test('temporary gear and hero effects change defenses only when recorded',()=>{
  const terra=player('terra')
  terra.level=18
  terra.ranks.ultimate=3
  terra.items[0]='golems-gift'
  terra.items[1]='unbroken-will'
  const {base,total}=buildStats(db,terra)
  near(total.physicalArmor,base.physicalArmor+40)
  terra.conditions={golem:3,terraLearned:1}
  near(buildStats(db,terra).total.physicalArmor,base.physicalArmor+40+12+12)
  terra.conditions.undying=1
  terra.conditions.unyielding=1
  near(buildStats(db,terra).total.physicalArmor,(base.physicalArmor+40+12+12+44)*1.25)
  const m=newMatch()
  const a=player('murdock')
  m.players[0]=a
  m.players[5]=terra
  a.items[0]='basilisk'
  a.eternal='knell'
  a.conditions={corrode:6,rust:4}
  const p=against(db,m,0)
  const before=p.target.total.physicalArmor
  const shot=armorEstimate(p,buildStats(db,p),{kind:'physical',slot:'primary'})
  near(shot.armor,before*(1-6*.045)*(1-4*.022)-(db.itemStats.basilisk.physicalPenetration??0))
  near(buildStats(db,terra).total.physicalArmor,before)
  const steel=player('steel')
  near(calculate(db,steel).find(r=>r.label==='Passive shield').value,buildStats(db,steel).total.health*.07)
})

test('item, crest and recommendation filters follow the hero and mode across reloads',()=>{
  let m=newMatch()
  m.players[0]=player('murdock')
  const target={type:'item',slot:0,seat:0}
  const defaultShop = picker(db,m,target)
  assert.match(defaultShop,/data-filter="Tier 3" aria-pressed="true"/)
  const state={tier:'Tier 2',order:'high',bonus:'physicalPower',build:'marksman',query:'honed'}
  rememberShop(m,'item',0,state)
  rememberShop(m,'crest',0,{order:'za'})
  rememberShop(m,'suggested',0,{kind:'Counter',order:'best'})
  rememberShop(m,'item',1,{tier:'Tier 1'})
  m=restore(db,JSON.parse(JSON.stringify(m)))
  assert.deepEqual(shopFor(m,'item',0),state)
  assert.deepEqual(shopFor(m,'item','trial'),state)
  assert.deepEqual(shopFor(m,'item',1),{tier:'Tier 1'})
  assert.deepEqual(shopFor(m,'item',2),{})
  assert.deepEqual(shopFor(m,'crest',0),{order:'za'})
  assert.deepEqual(shopFor(m,'suggested'),{kind:'Counter',order:'best'})
  const saved=picker(db,m,{...target,slot:3})
  assert.match(saved,/data-filter="Tier 2" aria-pressed="true"/)
  assert.match(saved,/value="honed"/)
  assert.doesNotMatch(saved,/<select/)
  m.mode='Other'
  assert.deepEqual(shopFor(m,'item',0),{})
  m.mode='Ranked'
  m.players[0]=player('grux')
  assert.deepEqual(shopFor(m,'item',0),{})
  m.players[0]=player('murdock')
  rememberShop(m,'item',0)
  assert.equal(picker(db,m,target),defaultShop)
  assert.deepEqual(shopFor(m,'crest',0),{order:'za'})
})

test('old and malformed filters cannot hide all results or inject markup',()=>{
  const m=restore(db,{shops:{
    'Other:fake:item':{}, 'Standard:grux:unknown':{}, 'Ranked:grux:item:more':{},
    'Ranked:murdock:item':{order:'prototype',tier:'Components',build:'bad',bonus:'toString',query:'"><img src=x>'},
    'Ranked:murdock:crest':{tier:'Tier 1',query:3,build:{}},
    'Ranked:murdock:suggested':{kind:'bad',query:'x'}
  }})
  assert.equal(Object.keys(m.shops).length,3)
  assert.deepEqual(shopFor(m,'item','trial'),{query:'"><img src=x>'})
  assert.deepEqual(shopFor(m,'crest','trial'),{})
  assert.deepEqual(shopFor(m,'suggested','trial'),{})
  const html=picker(db,m,{type:'item',seat:'trial',slot:0})
  assert.doesNotMatch(html,/<img src=x>/)
  assert.match(html,/value="&quot;&gt;&lt;img src=x&gt;"/)
})

test('assembly previews net stat and ability changes and keeps manual slot edits independent',()=>{
  const m=newMatch()
  const p=m.trial
  p.items=['shortsword','', 'shortsword', 'tunic', '', '']
  const plan=assembly(db,p,'honed-kris',1)
  assert.equal(plan.remaining,300)
  const applied=replaced(p,1,'honed-kris',plan.consumed)
  assert.deepEqual(applied.items,['','honed-kris','','tunic','',''])
  assert.deepEqual(p.items,['shortsword','','shortsword','tunic','',''])
  const delta=consumed=>preview(db,p,1,'honed-kris',undefined,consumed).find(r=>r.key==='physicalPower')
  assert.equal(delta().to-delta().from,20)
  assert.equal(delta(plan.consumed).to-delta(plan.consumed).from,4)
  const html=results(db,m,{type:'item',seat:'trial',slot:1},'honed kris','Tier 2')
  const recipe=html.split('data-recipe="honed-kris"')[1]
  assert.match(recipe,/Assemble Honed Kris · 300 gold/)
  assert.match(recipe,/Uses #1 Shortsword, #3 Shortsword/)
  assert.match(recipe,/Static Trap <b class="gain">\+4<\/b>/)
  assert.match(html,/data-value="honed-kris"/)
})
