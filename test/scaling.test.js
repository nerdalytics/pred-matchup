import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {catalog, player, restore} from '../match.js'
import { buildStats, replaced } from '../stats.js'
import { calculate, maxRank, ratingPercent, remainingArmor, specialEffects } from '../scaling.js'
import {kit, scaleSummary, abilityChanges} from '../ability-view.js'
import {compile} from '../scripts/timings.mjs'
import {records} from '../history.js'
import { abilities, compareSkills, attributes, outputs } from '../stats-view.js'

const data = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)))
const db = catalog(...['heroes','items','eternals','strategy','hero-stats','item-stats',
  'abilities','scaling','modifiers','timings'].map(data))
const current = data('patch-history')
const legacy = data('history-legacy')
const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-8, `${a} expected ${b}`)
const value = (p,slot,kind) => calculate(db,p).find(r=>r.slot === slot && r.kind === kind).value

test('every hero has sourced effects, valid ranks and finite estimates at all levels', () => {
  assert.deepEqual(Object.keys(db.scaling).sort(), [...db.heroes.keys()].sort())
  for (const id of db.heroes.keys()) {
    const p = player(id)
    p.items.splice(0,3,'plasma-blade','stonewall','overseer')
    for (const slot of Object.keys(abilities)) {
      const count = maxRank(db,id,slot)
      assert.ok(count >= 1 && count <= 6)
      const rows = db.scaling[id][slot]
      if (!rows) {
        assert.equal(`${id}/${slot}`,'riktor/passive')
        assert.match(db.abilities[id][slot].reference, /^https:\/\//)
        continue
      }
      assert.ok(rows.length)
      for (const row of rows) {
        assert.ok(Object.hasOwn(outputs,row.kind))
        for (const source of [row.source,...(row.also ?? [])]) {
          assert.match(db.timings.patches[source]?.url ?? source, /^https:\/\//)
        }
        for (const key of Object.keys(row.terms)) assert.ok(Object.hasOwn(attributes,key),key)
        for (const series of [row.base,...Object.values(row.terms)].filter(Array.isArray)) {
          assert.equal(series.length, row.levels?.length ?? maxRank(db,id,row.rankSlot ?? slot),`${id}/${slot}`)
        }
      }
    }
    for (let level=1; level<=18; level++) {
      p.level = level
      for (const slot of Object.keys(abilities)) p.ranks[slot] = Math.min(level,maxRank(db,id,slot))
      for (const r of calculate(db,p)) assert.ok(Number.isFinite(r.value), `${id}/${r.label}`)
      if (level===1 || level===18) assert.doesNotMatch(kit(db,p) + scaleSummary(db,p), /undefined|NaN|Infinity/)
    }
  }
})

test('Murdock distinguishes total and bonus power and physical and magical outputs', () => {
  const p = player('murdock')
  assert.equal(value(p,'primary','magical'), 40 + 57)
  assert.equal(value(p,'ultimate','physical'),280)
  const changes = compareSkills(db,p,0,'plasma-blade')
  const delta = slot => changes.find(r=>r.slot===slot)
  assert.equal(delta('primary').to - delta('primary').from, 89)
  assert.equal(delta('ultimate').to - delta('ultimate').from, 87)
  assert.equal(p.items[0],'')
  const equipped = replaced(p,0,'plasma-blade')
  const removal = compareSkills(db,equipped,0,'')
  assert.ok(removal.some(r=>r.slot==='ultimate' && r.to-r.from===-87))
  const swap = compareSkills(db,equipped,0,'stonewall')
  assert.deepEqual(swap,removal)
  p.ranks.ultimate = 3
  p.level = 18
  assert.equal(value(p,'ultimate','physical'),580)
  assert.match(scaleSummary(db,p),/120%/)
})

test('Grux heals once per target and health changes the heal independently of cleave', () => {
  const p = player('grux')
  near(value(p,'alternative','physical'),71.3)
  near(value(p,'alternative','heal'),13.5)
  p.hp = 50
  for (const [i,rate] of [4,6.5,9,11.5,14].entries()) {
    p.ranks.alternative = i+1
    near(value(p,'alternative','heal'),675*(2+rate/2)/100)
  }
  const changes = compareSkills(db,p,0,'stonewall')
  assert.equal(changes.length,1)
  near(changes[0].to-changes[0].from,24.75)
  const atMax = health => {
    const build = buildStats(db,p)
    build.total.health = health
    return calculate(db,p,build).find(r=>r.kind==='heal').value
  }
  near(atMax(2000),180)
  near(atMax(2100),189)
  assert.equal(value(p,'primary','physical'),60)
  assert.equal(value(p,'secondary','physical'),85)
})

test('slot bonuses apply after scaling, while extra hits and unknown curves stay separate', () => {
  let p = replaced(player('murdock'),0,'overseer')
  near(value(p,'ultimate','physical'), (280+85)*1.15)
  near(value(p,'primary','magical'), 97+85*1.2)
  p = replaced(player('murdock'),0,'entropy')
  near(specialEffects(buildStats(db,p))[0].amount,3+70*.035)
  near(value(p,'primary','magical'),97+70*1.2)
  assert.match(abilityChanges(db,p,1,'nuclear-rounds'),/10–20%/)
  const ranged = replaced(player('murdock'),0,'nuclear-rounds')
  const rows = calculate(db,ranged)
  const shot = rows.find(row=>row.slot === 'ultimate' && row.damage)
  near(shot.range[0],308)
  near(shot.range[1],336)
  assert.ok(!rows.find(row=>row.slot==='basic').range)
  assert.match(kit(db,ranged), /308–336/)
  assert.match(abilityChanges(db,ranged,0,''), /308–336 → 280/)
  assert.match(kit(db,replaced(ranged,1,'overseer')), /combined effect is unverified/)
  assert.ok(!calculate(db,replaced(player('grux'),0,'nuclear-rounds')).find(r=>r.kind==='heal').range)
  const curse = replaced(player('murdock'),0,'cursed-ring')
  near(value(curse,'basic','physical'),(57+35*.9)*.75)
  near(buildStats(db,curse).total.attackSpeed,(120+35)*1.2)
  assert.match(abilityChanges(db,player('neon'),0,'codex'),/Known terms only/)
})

test('Dusk item previews identify the per-stack change even when its initial hit stays flat', () => {
  const kira = player('kira')
  const changes = abilityChanges(db,kira,0,'plasma-blade')
  assert.match(changes, /Dusk · Per Vengeance stack <b class="gain">\+5\.25<\/b>/)
  assert.doesNotMatch(changes, /Dusk · Initial damage/)
  const equipped = replaced(kira,0,'plasma-blade')
  assert.match(abilityChanges(db,equipped,0,''), /Dusk · Per Vengeance stack <b class="loss">−5\.25<\/b>/)
})

test('percentage reduction, stat conversions and hero passives use the correct inputs', () => {
  near(remainingArmor([30,20]),.56)
  near(ratingPercent(25),20)
  const p = player('grux')
  p.items.splice(0,3,'stonewall','aegis-of-agawar','world-breaker')
  const {base,total} = buildStats(db,p)
  const gain = total.health-base.health
  near(total.magicalPower,db.itemStats['world-breaker'].magicalPower+gain*.05)
  const flipped = buildStats(db,{...p,items:p.items.toReversed()})
  assert.deepEqual(flipped.total,total)
  p.hp = 39
  near(buildStats(db,p).total.physicalArmor,total.physicalArmor/1.1*1.2)
  const renamed = structuredClone(db.modifiers)
  for (const effect of renamed['aegis-of-agawar']) effect.name = 'Translated effect'
  assert.deepEqual(buildStats({...db,modifiers:renamed},p).total,buildStats(db,p).total)
  for (const [id,key,rate] of [['legion','abilityHaste',.7],['eden','physicalPower',.6]]) {
    const b = buildStats(db,replaced(player(id),0,'plasma-blade'))
    near(b.total[key],(b.base[key] ?? 0)+(db.itemStats['plasma-blade'][key] ?? 0)+rate*30)
  }
})

test('history covers every slot, keeps sources and compiles the checked-in timings', () => {
  assert.deepEqual(compile(current),db.timings)
  for (const id of db.heroes.keys()) {
    const seen = new Set()
    for (const h of [current,legacy]) {
      for (const r of h.heroes[id] ?? []) {
        assert.ok(r.slot==='general' || r.slot in abilities)
        assert.match(h.patches[r.version].url,/^https:\/\/www\.predecessorgame\.com\//)
        seen.add(r.slot)
      }
    }
    for (const slot of Object.keys(abilities)) assert.ok(seen.has(slot), `${id}/${slot}`)
  }
  const text = records(current,'grux','alternative','missing 1.14.4')
  assert.match(text,/4%\/6.5%\/9%\/11.5%\/14%/)
  assert.doesNotMatch(text,/Primary|Secondary|Ultimate/)
  assert.equal(records(current,'grux','primary','missing 1.14.4'),'')
})

test('per-player ranks and scenarios round-trip and ignore invalid values', () => {
  const grux = {...player('grux'),ranks:{alternative:5},hp:50,targetHp:35,targetMax:4000}
  const bad = {...player('murdock'),hp:-1,targetMax:Infinity,targetHp:'100',ranks:{ultimate:7}}
  const m = restore(db,{players:[grux],trial:bad})
  assert.deepEqual(m.players[0],grux)
  assert.deepEqual(m.trial,player('murdock'))
})
