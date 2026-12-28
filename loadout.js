import {killGroups} from './kills.js'

// The pair of minor blessings is positional. Never match by name across Eternals.
export function choices(db,p) {
  const deity = db.blessings?.eternals?.[p.eternal]
  const minors = (deity?.minor ?? []).map((group,i) => group.find(row=>row.id === p.minors?.[i]))
  const augment = db.augments?.[p.hero]?.find(row=>row.id === p.augment)
  return {deity, minors, augment}
}

export function progress(db,p) {
  const {deity,minors,augment} = choices(db,p)
  return [deity,...minors,augment].filter(Boolean).length
}

export function changeChoice(db,p,key,id) {
  if (typeof id !== 'string') return
  if (key === 'eternal') {
    if (p.eternal === id || (id && !db.eternals.has(id))) return
    p.eternal = id
    p.minors = ['','']
  } else if (key === 'augment') {
    if (id && !db.augments?.[p.hero]?.some(a=>a.id===id)) return
    p.augment = id
  } else {
    const group = key==='first' ? 0 : key==='second' ? 1 : -1
    if (group===-1 || (id && !choices(db,p).deity?.minor[group]?.some(row=>row.id===id))) return
    p.minors[group] = id
  }
  prune(db,p)
}

export function sources(db,p) {
  const {deity, minors, augment} = choices(db,p)
  const list = []
  if (deity) list.push({...deity,id:`major-${p.eternal}`,name:db.eternals.get(p.eternal).name})
  for (const [i,row] of minors.entries()) if (row) list.push({...row,id:`minor-${p.eternal}-${i}-${row.id}`})
  if (augment) list.push({...augment,id:`augment-${p.hero}-${p.augment}`})
  return list
}

// A missing condition leaves combat on Auto. Stored zeroes are explicit
// locks so selecting Ranged or Body survives a reload and a role change.
export const stances = {
  eden: {id:'melee', options:{0:'Ranged',1:'Melee',auto:'Auto'}},
  wukong: {id:'spirit', options:{0:'Body',1:'Spirit',auto:'Auto'}},
}

// Counts and switches are inputs, never inferred from an item or hero pick.
export function controls(db,p) {
  const fields = new Map()
  const count = (id,name,max=100000) => fields.set(id,{id,name,max})
  const toggle = (id,name,initial=0) => fields.set(id,{id,name,initial,toggle:true,max:1})
  for (const source of sources(db,p)) {
    for (const r of source.rules ?? []) {
      if (r.conditional) toggle(`${source.id}-active`,`${source.name} active`)
      if (r.requiresReady) toggle(`${source.id}-ready`,`${source.name} ready`,1)
      if (r.stack || r.perStack != null || r.multiplierPerStack != null || r.minStacks) {
        const id = r.stack || source.id
        const title = db.blessings?.stacks?.[id] ?? source.stackLabel ?? `${source.name} stacks`
        count(id,title,r.maxStacks ?? fields.get(id)?.max)
      }
    }
  }
  if (p.eternal === 'lotus') count('lotusDamage','Lotus damage rolls')
  if (p.eternal === 'nihil') count('doom','Doom stacks')
  const stance = stances[p.hero]
  if (stance) fields.set(stance.id,{id:stance.id,name:'Combat stance',max:1,stance:true})
  if (p.hero === 'sevarog') count('souls','Souls',9999)
  if (p.hero === 'narbash') count('nearby','Nearby heroes',9)
  if (p.augment === 'master-of-spears') toggle('augment-zarus-master-of-spears-active','Preview thrown Spear of Nyr')
  if (p.hero === 'gadget') count('fda','FDA stacks')
  if (p.hero === 'renna') count('essence','Essence collected',9999)
  if (p.hero === 'feng-mao') count('uniqueTakedowns','Different heroes taken down',5)
  if (p.hero === 'akeron' && p.augment !== 'roar-of-torment') count('consumeHealth','Permanent HP from Consume')
  if (p.hero === 'zarus') count('coliseumPower','Permanent physical power from Coliseum')
  if (p.hero === 'iggy-scorch' && p.augment === 'hold-this') count('molotovHits','Previous Molotov explosion hits on heroes')
  if (p.hero === 'rampage') toggle('jungle','In jungle')
  if (p.hero === 'rampage') toggle('behemoth','Behemoth active')
  if (p.hero === 'terra') {
    toggle('terraLearned','Ultimate learned')
    toggle('unyielding','Ultimate active')
  }
  if (p.hero === 'terra') toggle('tower','Under a tower')
  if (p.hero === 'wraith') toggle('drone','Solstone Drone')
  if (p.eternal==='knell') count('rust','Rust stacks on target',4)
  if (p.minors?.includes('breach')) toggle('breach','Breach on target')
  if (p.items.some(id=>['basilisk','viper','ruthless-broadsword'].includes(id))) count('corrode','Corrode stacks on target',6)
  if (p.items.includes('magnify')) count('magnify','Shredding Spells stacks on target',5)
  if (p.items.includes('golems-gift')) count('golem','Stone Skin stacks',5)
  if (p.items.includes('mistmeadow-buckler')) toggle('mistwood','Mistwood Guard at 100 charges')
  if (p.items.includes('transference')) toggle('ionizing','Shielded with Transference')
  if (p.items.includes('unbroken-will')) toggle('undying','Unbroken Will active')
  if (p.items.includes('vainglory')) count('pride','Vainglory stacks',10)
  if (p.items.includes('citadel')) toggle('intimidation','Target in Citadel range')
  if (p.items.includes('forticus')) count('forticus','Forticus stacks')
  if (p.items.includes('citadel')) count('citadel','Enemies in Citadel range',5)
  if (p.items.includes('crystalline-cuirass')) count('cuirass','Cuirass stacks',5)
  if (p.items.includes('alternator')) count('alternatorHits','Alternator · Alternate casts that damaged heroes',15)
  if (p.items.includes('catalytic-drive')) count('driveExecutions','Catalytic Drive · Executions',20)
  if (p.items.includes('malady')) count('demise','Starting Demise stacks · Malady')
  if (p.items.includes('soulbinder')) count('farseer','Starting Farseer stacks · Soulbinder')
  if (p.items.includes('gaia-greaves')) count('tremor','Starting Tremor charges',100)
  if (p.items.some(id=>['rapid-rapier','omen','lightning-hawk','storm-breaker'].includes(id)))
    count('momentum','Starting Momentum charges',100)
  if (p.crest==='saphirs-mantle') {
    toggle('saphir','Saphir’s Mantle active')
    count('saphirHealth','Permanent HP from mantle')
  }
  if (p.crest==='razorback') toggle('razorback','Razorback active')
  if (p.crest==='ortus') count('ortusTakedowns','Starting Ortus stacks · Takedowns during Limit Breaker')
  if (p.crest==='obelisk') count('obeliskSouls','Starting Obelisk souls')
  if (p.hero) count('extraHealth','Other bonus HP')
  // Keep the same IDs for the old Unit kills, River buffs and Overlord
  // inputs so bookmarked and locally saved counts migrate without a copy.
  for (const group of killGroups(db,p)) {
    for (const field of group.fields) fields.set(field.id,field)
  }
  return [...fields.values()]
}

export function prune(db,p,values=p.conditions) {
  const valid = {}
  for (const {id,max} of controls(db,p)) {
    const n = values?.[id]
    if (Number.isInteger(n) && n>=0 && n<=max) valid[id]=n
  }
  p.conditions = valid
}

// Also applied at cast time if Rampage enters Behemoth mid-fight.
export const rumbleReduction = 0.35

export function activeRules(db,p) {
  const flags = p.conditions ?? {}
  const ranged = p.hero === 'eden' ? !flags.melee : db.heroStats[p.hero]?.base.attackRange >= 1300
  const rules = []
  if (p.hero==='ikra' && ['xyris','vesh'].includes(p.eternal)) rules.push({
    name:'Herald · Sovereigns',scope:'secondary',cooldownMultiplier:0.75,
    url:'https://www.predecessorgame.com/en-US/news/patch-notes/Patch_Notes_1.15'
  })
  if (p.hero==='rampage' && flags.behemoth) rules.push({
    name:'Behemoth',scope:'secondary',cooldownMultiplier:1-rumbleReduction,
    url:'https://www.predecessorgame.com/en-US/news/patch-notes/v1-12-patch-notes'
  })
  for (const source of sources(db,p)) {
    for (const r of source.rules ?? []) {
      if (r.conditional && !flags[`${source.id}-active`]) continue
      if (r.requiresReady && flags[`${source.id}-ready`]===0) continue
      if (r.aboveHp != null && p.hp <= r.aboveHp) continue
      if (r.minLevel && p.level < r.minLevel) continue
      const count = Math.min(flags[r.stack || source.id] ?? 0,r.maxStacks ?? Infinity)
      if (r.minStacks && count < r.minStacks) continue
      const rule = {...r, name:source.name, url:source.url}
      if (r.perLevel != null || r.perStack != null) {
        const per = ranged ? r.rangedPerStack ?? r.perStack : r.perStack
        rule.flat = (r.flat ?? 0) + (r.perLevel ?? 0)*p.level + (per ?? 0)*count
      }
      if (r.multiplierPerLevel != null || r.multiplierPerStack != null) {
        const per = ranged ? r.rangedMultiplierPerStack ?? r.multiplierPerStack : r.multiplierPerStack
        rule.multiplier = (r.multiplier ?? 1) + (r.multiplierPerLevel ?? 0)*p.level + (per ?? 0)*count
      }
      rules.push(rule)
    }
  }
  return rules
}
