import {openingCharges} from './item-charges.js'
import {killInputs, maxKills} from './kills.js'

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
export const stances = { eden:'melee', wukong:'spirit' }

// Counts and switches are inputs, never inferred from an item or hero pick.
export function controls(db,p) {
  const fields = new Map()
  const count = (id,max=100000,source) => fields.set(id,{id,max,source})
  const toggle = (id,source,initial=0) => fields.set(id,{id,source,initial,toggle:true,max:1})
  for (const source of sources(db,p)) {
    for (const r of source.rules ?? []) {
      if (r.conditional) toggle(`${source.id}-active`,source)
      if (r.requiresReady) toggle(`${source.id}-ready`,source,1)
      if (r.stack || r.perStack != null || r.multiplierPerStack != null || r.minStacks) {
        const id = r.stack || source.id
        count(id,r.maxStacks ?? fields.get(id)?.max,source)
      }
    }
  }
  if (p.eternal === 'lotus') count('lotusDamage')
  if (p.eternal === 'nihil') count('doom')
  const stance = stances[p.hero]
  if (stance) fields.set(stance,{id:stance,max:1,stance:true})
  if (p.hero === 'sevarog') count('souls',9999)
  if (p.hero === 'narbash') count('nearby',9)
  if (p.augment === 'master-of-spears') toggle('augment-zarus-master-of-spears-active')
  if (p.hero === 'gadget') count('fda')
  if (p.hero === 'renna') count('essence',9999)
  if (p.hero === 'feng-mao') count('uniqueTakedowns',5)
  if (p.hero === 'akeron' && p.augment !== 'roar-of-torment') count('consumeHealth')
  if (p.hero === 'zarus') count('coliseumPower')
  if (p.hero === 'iggy-scorch' && p.augment === 'hold-this') count('molotovHits')
  if (p.hero === 'rampage') toggle('jungle')
  if (p.hero === 'rampage') toggle('behemoth')
  if (p.hero === 'terra') {
    toggle('terraLearned')
    toggle('unyielding')
  }
  if (p.hero === 'terra') toggle('tower')
  if (p.hero === 'wraith') toggle('drone')
  if (p.eternal==='knell') count('rust',4)
  if (p.minors?.includes('breach')) toggle('breach')
  if (p.items.some(id=>['basilisk','viper','ruthless-broadsword'].includes(id))) count('corrode',6)
  if (p.items.includes('magnify')) count('magnify',5)
  if (p.items.includes('golems-gift')) count('golem',5)
  if (p.items.includes('mistmeadow-buckler')) toggle('mistwood')
  if (p.items.includes('transference')) toggle('ionizing')
  if (p.items.includes('unbroken-will')) toggle('undying')
  if (p.items.includes('vainglory')) count('pride',10)
  if (p.items.includes('citadel')) toggle('intimidation')
  if (p.items.includes('forticus')) count('forticus')
  if (p.items.includes('citadel')) count('citadel',5)
  if (p.items.includes('crystalline-cuirass')) count('cuirass',5)
  if (p.items.includes('alternator')) count('alternatorHits',15)
  if (p.items.includes('catalytic-drive')) count('driveExecutions',20)
  if (p.items.includes('malady')) count('demise')
  if (p.items.includes('soulbinder')) count('farseer')
  for (const item of p.items) {
    const pool = openingCharges[item]
    if (pool) fields.set(pool.id,{...pool,initial:pool.max})
  }
  if (p.crest==='saphirs-mantle') {
    toggle('saphir')
    count('saphirHealth')
  }
  if (p.crest==='razorback') toggle('razorback')
  if (p.crest==='ortus') count('ortusTakedowns')
  if (p.crest==='obelisk') count('obeliskSouls')
  if (p.hero) count('extraHealth')
  // Keep the same IDs for the old Unit kills, River buffs and Overlord
  // inputs so bookmarked and locally saved counts migrate without a copy.
  for (const group of killInputs(db,p)) {
    for (const id of group.fields) fields.set(id,{id,max:maxKills,kill:true})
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
    scope:'secondary',cooldownMultiplier:0.75,url:db.timings?.patches?.['1.15']?.url
  })
  if (p.hero==='rampage' && flags.behemoth) rules.push({
    scope:'secondary',cooldownMultiplier:1-rumbleReduction,url:db.timings?.patches?.['1.12']?.url
  })
  for (const source of sources(db,p)) {
    for (const r of source.rules ?? []) {
      if (r.conditional && !flags[`${source.id}-active`]) continue
      if (r.requiresReady && flags[`${source.id}-ready`]===0) continue
      if (r.aboveHp != null && p.hp <= r.aboveHp) continue
      if (r.minLevel && p.level < r.minLevel) continue
      const count = Math.min(flags[r.stack || source.id] ?? 0,r.maxStacks ?? Infinity)
      if (r.minStacks && count < r.minStacks) continue
      const rule = {...r, sourceId:source.id, name:source.name, url:source.url}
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
