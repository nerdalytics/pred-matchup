import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog, newMatch, player, restore} from '../match.js'
import {changeChoice, choices, controls, progress, prune, sources} from '../loadout.js'
import {loadout} from '../loadout-view.js'
import {perkImage} from '../perk-images.js'
import { buildStats } from '../stats.js'
import {calculate, specialEffects} from '../scaling.js'
import heroes from '../data/heroes.json' with {type:'json'}
import items from '../data/items.json' with {type:'json'}
import eternals from '../data/eternals.json' with {type:'json'}
import strategy from '../data/strategy.json' with {type:'json'}
import heroStats from '../data/hero-stats.json' with {type:'json'}
import itemStats from '../data/item-stats.json' with {type:'json'}
import abilities from '../data/abilities.json' with {type:'json'}
import scaling from '../data/scaling.json' with {type:'json'}
import modifiers from '../data/modifiers.json' with {type:'json'}
import timings from '../data/timings.json' with {type:'json'}
import blessings from '../data/blessings.json' with {type:'json'}
import augments from '../data/augments.json' with {type:'json'}
import { stats } from '../stats-view.js'

const db = catalog(heroes,items,eternals,strategy,heroStats,itemStats,abilities,scaling,
  modifiers,timings,blessings,augments)

function equipped(hero, eternal='', first='', second='', augment='') {
  const p = player(hero)
  for (const [key,id] of Object.entries({eternal,first,second,augment})) changeChoice(db,p,key,id)
  assert.deepEqual([p.eternal,...p.minors,p.augment],[eternal,first,second,augment])
  return p
}

function near(actual, expected) {
  assert.ok(Math.abs(actual-expected) < 1e-8, `Expected ${expected}, got ${actual}`)
}

test('every hero augment works with all nine pairs of minor blessings per Eternal', () => {
  assert.deepEqual(Object.keys(augments).sort(), [...db.heroes.keys()].sort())
  assert.deepEqual(Object.keys(blessings.eternals).sort(), [...db.eternals.keys()].sort())
  for (const rows of Object.values(augments)) {
    assert.equal(rows.length,3)
    assert.equal(new Set(rows.map(r=>r.id)).size,3)
    for (const row of rows) {
      assert.ok(row.id && row.name && row.text)
      assert.match(row.url,/^https:\/\//)
    }
  }
  const minorIds = new Set()
  for (const [id,deity] of Object.entries(blessings.eternals)) {
    assert.deepEqual(deity.minor.map(row=>row.length),[3,3])
    for (const row of [deity,...deity.minor.flat()]) {
      assert.ok(row.versions.some(v=>blessings.sources[v]===row.url))
      assert.ok(row.versions.every(v=>blessings.sources[v]))
      if (row!==deity) {
        assert.ok(row.id && !minorIds.has(row.id))
        minorIds.add(row.id)
      }
    }
    for (const a of deity.minor[0]) for (const b of deity.minor[1]) {
      for (const [hero,rows] of Object.entries(augments)) for (const augment of rows) {
        const p = equipped(hero,id,a.id,b.id,augment.id)
        const selected = choices(db,p)
        assert.equal(selected.deity,deity)
        assert.equal(selected.minors[0],a)
        assert.equal(selected.minors[1],b)
        assert.equal(selected.augment,augment)
        assert.equal(progress(db,p),4)
        p.level = 18
        for (const field of controls(db,p)) p.conditions[field.id] = Math.min(5,field.max)
        const build = buildStats(db,p)
        const {total} = build
        assert.ok(total.health>0)
        for (const [key,n] of Object.entries(total)) {
          if (!stats[key] || !Number.isFinite(n)) assert.fail([hero,id,a.id,b.id,augment.id,key,n].join(' '))
        }
        for (const row of calculate(db,p,build)) {
          if (!Number.isFinite(row.value)) assert.fail([hero,id,a.id,b.id,augment.id,row.label].join(' '))
        }
      }
    }
  }
  assert.equal(minorIds.size,6*eternals.length)
})

test('invalid choices leave the build untouched and changing Eternal clears only dependent choices', () => {
  const p = equipped('grux','krix','bulk','cannibalism','red-mist')
  p.conditions = {krixHits:7,takedowns:2,'augment-grux-red-mist':3,extraHealth:10}
  const saved = structuredClone(p)
  for (const [key,id] of [['first','cannibalism'],['second','bulk'],['first','lich'],
    ['augment','martial-law'],['eternal','missing'],['eternal','krix'],['wrong',''],
    ['augment',false],['first',0],['second',null]]) {
    changeChoice(db,p,key,id)
    assert.deepEqual(p,saved)
  }
  changeChoice(db,p,'eternal','vesh')
  assert.deepEqual(p.minors,['',''])
  assert.equal(p.augment,'red-mist')
  assert.deepEqual(p.conditions,{takedowns:2,'augment-grux-red-mist':3,extraHealth:10})
  assert.equal(progress(db,p),2)
  changeChoice(db,p,'augment','')
  assert.deepEqual(p.conditions,{takedowns:2,extraHealth:10})
  changeChoice(db,p,'eternal','')
  changeChoice(db,p,'first','lich')
  assert.equal(progress(db,p),0)
  assert.deepEqual(sources(db,p),[])
})

test('restoring loadouts preserves separate players, trial conditions and partial choices', () => {
  const m = newMatch()
  m.players[0] = equipped('grux','krix','bulk','cannibalism','red-mist')
  m.players[0].conditions = {krixHits:4,takedowns:3,'augment-grux-red-mist':1}
  m.players[1] = equipped('murdock','krix','','thick-hide')
  m.players[5] = equipped('eden','satariel','risen','rite','focal-lens')
  m.players[5].conditions = {melee:1,fearless:6}
  m.trial = equipped('murdock','idrisil','mending','glacier','martial-law')
  m.trial.conditions = {'major-idrisil-ready':0,glacier:8}
  assert.deepEqual(restore(db,JSON.parse(JSON.stringify(m))),m)
  const restored = restore(db,{players:[
    {hero:'grux',eternal:'missing',minors:['bulk','cannibalism'],augment:'martial-law',conditions:{krixHits:2}},
    {hero:'grux',eternal:'krix',minors:['cannibalism','bulk'],augment:'red-mist'},
    {hero:'eden',eternal:'satariel',minors:[false,0],augment:0,conditions:{melee:2,fearless:7,extraHealth:-2}},
    {hero:'murdock',eternal:'idrisil',minors:['mending','glacier'],conditions:{glacier:'2',extraHealth:1.5}}
  ]})
  assert.deepEqual(restored.players[0],player('grux'))
  assert.deepEqual(restored.players[1],equipped('','krix'))
  assert.deepEqual(restored.players[2],equipped('eden','satariel'))
  assert.deepEqual(restored.players[3],equipped('murdock','idrisil','mending','glacier'))
})

test('Krix applies melee or ranged gains, then Bulk scales total health including gear and takedowns', () => {
  for (const [hero,melee,perHit] of [['grux',0,5],['murdock',0,2],['eden',1,5],['eden',0,2]]) {
    const p = equipped(hero,'krix','bulk','cannibalism')
    p.level = 10
    p.items[0] = 'stonewall'
    p.crest = 'guardian-crest'
    p.conditions = {melee,krixHits:4,takedowns:3}
    const {base,total} = buildStats(db,p)
    near(total.health,(base.health+275+40+4*perHit+75)*1.05)
    changeChoice(db,p,'second','feeding-frenzy')
    assert.equal(p.conditions.takedowns,3)
    near(buildStats(db,p).total.health,total.health-75*1.05)
  }
})

test('Satariel trades max health for stats, caps Fearless at six and grants Risen from three', () => {
  for (const [hero,loss] of [['grux',0.065],['murdock',0.075]]) {
    const p = equipped(hero,'satariel','risen','rite')
    p.level = 12
    p.items[0] = 'plasma-blade'
    for (const stacks of [0,2,3,6,9,0]) {
      p.conditions.fearless = stacks
      const {base,total} = buildStats(db,p)
      const n = Math.min(stacks,6)
      near(total.health,base.health*(0.94-loss*n))
      near(total.physicalPower,(base.physicalPower+35)*(1.04+0.04*n))
      near(total.magicalPower,45*(1.04+0.04*n))
      near(total.attackSpeed,(base.attackSpeed+30)*(1.04+0.04*n))
      assert.equal(total.abilityHaste,27)
      assert.equal(total.omnivamp??0,n>=3?15:0)
    }
    p.items[1] = 'dust-devil'
    changeChoice(db,p,'second','broken-wings')
    const {base,total} = buildStats(db,p)
    assert.equal(total.movementSpeed,base.movementSpeed)
    assert.equal(total.abilityHaste??0,0)
  }
})

test('Demiurge boosts listed item stats and effect damage separately, excluding crest and blessing grants', () => {
  const p = equipped('murdock','demiurge','construct','cursed-corrupted')
  p.crest = 'assassin-crest'
  p.items[0] = 'plasma-blade'
  p.items[1] = 'entropy'
  for (const level of [1,10,18]) {
    p.level = level
    const build = buildStats(db,p)
    const {base,total} = build
    near(total.health,base.health+10*level)
    near(total.physicalPower,base.physicalPower+6+35*1.1)
    near(total.magicalPower,115*1.1)
    near(total.abilityHaste,6+10*1.1+0.75*level+22*0.8)
    assert.equal(total.critChance,0)
    near(specialEffects(build).find(e=>e.name==='Degradation').amount,(3+115*1.1*0.035)*1.1)
  }
  changeChoice(db,p,'first','bio-mechanical-fusion')
  changeChoice(db,p,'second','memory-leak')
  p.conditions.manaCharges = 400
  const {base,total} = buildStats(db,p)
  near(total.physicalPower,base.physicalPower+6+35*1.1+15)
  near(total.critChance,22)
  near(total.mana,base.mana+400)
  near(total.movementSpeed,base.movementSpeed*1.04)
})

test('Idrisil requires readiness and strictly more than 30% health for both armor bonuses', () => {
  const p = equipped('grux','idrisil','mending','glacier')
  p.items[0] = 'stonewall'
  p.conditions.glacier = 6
  for (const [hp,ready,factor] of [[100,undefined,1.15],[31,1,1.15],[30,1,1],[29,1,1],[70,0,1]]) {
    p.hp = hp
    p.conditions['major-idrisil-ready'] = ready
    const {base,total} = buildStats(db,p)
    near(total.physicalArmor,(base.physicalArmor+70)*factor)
    near(total.magicalArmor,(base.magicalArmor+6)*factor)
  }
})

test('Nihil scales Doom by levels gained and takedowns before applying separate armor stacks', () => {
  const p = equipped('murdock','nihil','growing-threat','adaptive-plating')
  p.level = 6
  p.conditions = {doom:3,takedowns:2,minutes:16,physicalPlating:10,magicalPlating:2}
  const {base,total} = buildStats(db,p)
  const bonus = 3*(1+0.175*7)
  near(total.physicalPower,base.physicalPower+bonus)
  near(total.magicalPower,2*bonus)
  near(total.physicalArmor,(base.physicalArmor+bonus)*1.1)
  near(total.magicalArmor,(base.magicalArmor+bonus)*1.02)
  assert.equal(total.omnivamp,5)
  prune(db,p,{minutes:15,doom:0,takedowns:2})
  assert.deepEqual(buildStats(db,p).total,base)
})

test('Vesh and Frozen Fury apply incremental level thresholds independently of the active switch', () => {
  const p = equipped('aurora','vesh','lich','','frozen-fury')
  for (const [level,steal,speed] of [[1,4,10],[5,4,10],[6,6,18],[10,6,18],[11,9,26],[16,12,34]]) {
    p.level = level
    for (const active of [0,1]) {
      p.conditions['augment-aurora-frozen-fury-active'] = active
      const {base,total} = buildStats(db,p)
      near(total.attackSpeed,base.attackSpeed+speed*active)
      assert.equal(total.magicalLifesteal,steal)
    }
  }
  changeChoice(db,p,'first','the-tenth-seal')
  assert.equal(buildStats(db,p).total.ultimateHaste,20)
  p.level = 9
  assert.equal(buildStats(db,p).total.ultimateHaste??0,0)
})

test('temporary blessings and augment stack controls are scoped to their sources', () => {
  const p = equipped('howitzer','vermis','brace','breach','sniper-shells')
  const brace = 'minor-vermis-0-brace-active'
  const shells = 'augment-howitzer-sniper-shells'
  assert.equal(controls(db,p).find(r=>r.id===shells).max,5)
  prune(db,p,{[brace]:1,[shells]:5})
  const {base,total} = buildStats(db,p)
  assert.equal(total.tenacity,100)
  assert.equal(total.omnivamp,7.5)
  near(total.attackSpeed,base.attackSpeed*1.2)
  changeChoice(db,p,'first','crush')
  assert.deepEqual(p.conditions,{[shells]:5})
  changeChoice(db,p,'augment','blast-off')
  assert.deepEqual(p.conditions,{})
  assert.deepEqual(buildStats(db,p).total,base)
  const cooldown = calculate(db,p).find(r=>r.slot==='secondary' && r.kind==='cooldown')
  near(cooldown.value,20*0.85)
})

test('hero augments affect only the intended skills and leave the shared skill data intact', () => {
  const p = equipped('murdock','','','','martial-law')
  const shot = calculate(db,p).find(r=>r.slot==='ultimate' && r.damage)
  near(shot.value,280*1.15)
  changeChoice(db,p,'augment','sting-operation')
  near(calculate(db,p).find(r=>r.slot==='ultimate' && r.damage).value,280)
  const wraith = equipped('wraith','','','','mystic-marksman')
  const hit = hero => calculate(db,hero).find(r=>r.slot==='alternative' && r.damage)
  assert.equal(hit(wraith).kind,'magical')
  assert.equal(hit(player('wraith')).kind,'physical')
})

test('every augment and minor blessing button uses the corresponding gallery artwork', () => {
  function checkButtons(p, options) {
    const panel = loadout(db,p,0,true)
    for (const entry of options) {
      const button = panel.split(`value="${entry.id}"`)[1]?.split('</button>')[0]
      assert.ok(button?.includes(`src="${perkImage(entry)}"`), entry.name)
    }
  }
  for (const [hero, entries] of Object.entries(augments)) checkButtons(player(hero), entries)
  for (const [id, deity] of Object.entries(blessings.eternals)) checkButtons(equipped('murdock',id), deity.minor.flat())
})

test('draft choices expose direct buttons, active effects and one selection per group', () => {
  const p = equipped('murdock','xyris','iron-will','bone-collector','justices-reach')
  const panel = loadout(db,p,0,true)
  assert.doesNotMatch(panel, /<select|· Loadout/i)
  assert.match(panel, /Murdock · Draft choices/)
  assert.match(panel, /data-choice="eternal" aria-haspopup="dialog"/)
  assert.match(panel, />Ready</)
  const {minors,augment} = choices(db,p)
  const summary = panel.split('</summary>')[0]
  for (const pick of [db.eternals.get(p.eternal),...minors,augment]) {
    assert.ok(summary.includes(`src="${perkImage(pick)}"`),pick.name)
  }
  for(const [key,value] of [['first',p.minors[0]],['second',p.minors[1]],['augment',p.augment]]) {
    const buttons = panel.split(`data-choice="${key}"`).slice(1).map(text=>text.split('>')[0])
    assert.equal(buttons.length,3)
    const active = buttons.filter(text=>text.includes('aria-pressed="true"'))
    assert.equal(active.length,1)
    assert.ok(active[0].includes(`value="${value}"`))
  }
  assert.match(panel, /Source for Iron Will/)
  assert.match(panel, /Source for Bone Collector/)
  assert.match(panel, /Source for Justice's Reach/)
  changeChoice(db,p,'eternal','')
  const partial=loadout(db,p,0,true)
  assert.doesNotMatch(partial, /data-choice="first"|data-choice="second"|Source for Iron Will/)
  assert.match(partial, />1\/4</)
  assert.match(partial, /Source for Justice's Reach/)
  changeChoice(db,p,'augment','')
  assert.doesNotMatch(loadout(db,p,0), /aria-pressed="true"|Source for Justice's Reach/)
  assert.equal(loadout(db,player(),0),'')
})
