import {blocked, conflicts} from './match.js'
import {scoreboardMatch} from './lanes.js'
import {canProtectAlly, itemImpact} from './item-impact.js'
import {alternateFit} from './item-fit.js'
import {itemGoal} from './item-goals.js'
import {deferManta, earlyPurchases, losesProgress} from './item-growth.js'
import {draftTurn} from './ranked.js'
import {currentForm, winBonus} from './ranked-form.js'

export {canProtectAlly}

// Group signals by player, so one build cannot look like five different threats.
function signals(db, players) {
  const result = new Map()
  for (const p of players) {
    const hero = db.heroes.get(p.hero)
    const gear = [db.eternals.get(p.eternal), ...[p.crest, ...p.items].map(id => db.items.get(id))]
    const tags = new Map()
    for (const entry of [hero, ...gear]) {
      if (!entry) continue
      const label = hero && entry !== hero ? `${hero.name} · ${entry.name}` : entry.name
      for (const tag of entry.tags) tags.set(tag, {label, gear: entry !== hero})
    }
    for (const [tag, source] of tags) {
      if (!result.has(tag)) result.set(tag, [])
      result.get(tag).push(source)
    }
  }
  const absent = {count:0, label:undefined, gear:false}
  for (const [tag,all] of result) {
    const gear = all.find(x => x.gear)
    result.set(tag, {count: all.length, label: (gear ?? all[0]).label, gear: Boolean(gear)})
  }
  return tag => result.get(tag) ?? absent
}

function rank(a, b) {
  return b.score - a.score || a.entry.name.localeCompare(b.entry.name, 'en')
}

export function suggestHeroes(db, match) {
  const form = currentForm(db, match)
  const allies = signals(db, match.players.slice(1, 5))
  const enemy = signals(db, match.players.slice(5))
  const order = db.strategy.starters[match.role]
  const {laterEnemies} = draftTurn(match)
  const candidates = []
  for (const entry of db.heroes.values()) {
    if (!entry.roles.includes(match.role) || blocked(match, entry.id, 0) || entry.id === match.players[0].hero) continue
    const has = tag => entry.tags.includes(tag)
    const idx = order.indexOf(entry.id)
    let score = (idx < 0 ? 0 : (order.length - idx) / order.length) + winBonus(form, entry.id)
    // A small blind-pick bonus fades as the enemy runs out of replies.
    // Never invent an opponent or a lane for an unrevealed pick.
    if (laterEnemies) {
      if (has('cc')) score += laterEnemies / 10
      if (['mobile','peel','shield','tank'].some(has)) score += laterEnemies / 10
    }
    let reason = entry.hint
    let strongest = 0
    function fit(condition, weight, text) {
      if (!condition) return
      score += weight
      if (weight > strongest) {
        reason = text
        strongest = weight
      }
    }
    const dive = enemy('dive')
    const tank = enemy('tank').count ? enemy('tank') : enemy('health')
    const mobile = enemy('mobile')
    const poke = enemy('poke')
    fit(dive.count && has('peel'), 3 + dive.count, `Peel when ${dive.label} dives in.`)
    fit(dive.count && has('mobile'), 2.5, `Stay out of reach when ${dive.label} dives.`)
    fit(mobile.count && has('cc'), 2 + mobile.count, `Use control to pin down ${mobile.label}.`)
    fit(tank.count && (has('shred') || has('attacks')), (has('shred') ? 3 : 1) + tank.count,
      `Keep pressure on ${tank.label} in longer fights.`)
    fit(poke.count && (has('engage') || has('dive')), 2 + poke.count,
      `Close the gap on ${poke.label} before the next volley.`)
    fit(enemy('burst').count && (has('tank') || has('shield')), 2.5,
      `Absorb the opening burst from ${enemy('burst').label}.`)
    fit(enemy('scaling').count && (has('burst') || has('poke')), 1.8,
      `Pressure ${enemy('scaling').label} before they scale.`)
    fit(allies('physical').count >= 2 && !allies('magical').count && has('magical'), 3,
      'Add magic damage to a physical lineup.')
    fit(allies('magical').count >= 2 && !allies('physical').count && has('physical'), 3,
      'Add physical damage to a magic-heavy lineup.')
    fit(allies('attacks').count && has('peel'), 2.3, `Keep ${allies('attacks').label} free to attack.`)
    fit(allies('cc').count && has('burst'), 2, `Follow ${allies('cc').label}’s control with burst damage.`)
    fit(allies('poke').count && !allies('tank').count && has('tank'), 2,
      `Hold the front line for ${allies('poke').label}.`)
    fit(allies('allyHeal').count && has('attacks'), 1.5, `Stay in the fight with healing from ${allies('allyHeal').label}.`)
    candidates.push({entry, reason, score})
  }
  return candidates.sort(rank)
}

// [enemy signal, effect to buy, base weight, explanation]. Weights are editorial.
const reactions = [
  ['heal', 'antiheal', 11, 'Reduce healing'],
  ['shield', 'antiShield', 10, 'Break through shields'],
  ['crit', 'antiCrit', 10, 'Soften critical hits'],
  ['attacks', 'antiAttack', 8, 'Counter basic attacks'],
  ['armor', 'physicalPen', 12, 'Pierce physical armor'],
  ['magicResist', 'magicPen', 12, 'Pierce magical armor'],
  ['health', 'antiHealth', 9, 'Punish high health'],
  ['tank', 'antiHealth', 8, 'Wear down the front line'],
  ['tank', 'physicalPen', 5, 'Prepare for physical armor'],
  ['tank', 'magicPen', 5, 'Prepare for magical armor'],
  ['cc', 'cleanse', 7, 'Escape crowd control'],
  ['cc', 'tenacity', 6, 'Shorten crowd control'],
  ['dive', 'peel', 6, 'Protect against dives'],
  ['burst', 'shield', 6, 'Survive burst damage'],
  ['poke', 'heal', 5, 'Recover between fights'],
  ['physical', 'armor', 4, 'Block physical damage'],
  ['magical', 'magicResist', 4, 'Block magic damage'],
  ['scaling', 'burst', 3, 'Look for early kills']
]

const synergies = [
  ['attacks','onHit','Add damage to repeated hits'],
  ['onHit','attacks','Trigger on-hit effects more often'],
  ['crit','attacks','Make more use of critical chance'],
  ['attacks','crit','Add critical damage to fast attacks'],
  ['poke','haste','Poke more often'],
  ['scaling','scaling','Build for extended matches'],
  ['burst','burst','Amplify burst damage'],
  ['heal','defense','Stay alive to keep healing'],
  ['shield','defense','Layer defenses'],
  ['shred','attacks','Keep armor reduction active'],
  ['peel','haste','Use protective abilities more often'],
  ['health','armor','Back up health with physical armor'],
  ['health','magicResist','Back up health with magical armor']
]

// Do not recommend a conditional item when a known hero lacks its trigger.
export function isCandidate(db, player, entry) {
  if (entry?.tier !== 'complete' || entry.evolvesFrom || conflicts(db, player, entry)) return false
  if (!player.hero) return true
  const allowed = db.strategy.requirements.find(group => group.items.includes(entry.id))
  if (allowed?.items.includes('windcaller')) return canProtectAlly(db,player)
  return !allowed || allowed.heroes.includes(player.hero)
}

// Resolve a seat without changing player IDs or copying the fight plans.
// A lane opponent influences threat priority, but never excludes the other four.
function perspective(db, input, seat) {
  const match = scoreboardMatch(db,input)
  const players = match.players.slice()
  players[0] = {...players[0],role:match.role}
  const me = players[seat]
  const side = seat < 5 ? 0 : 5
  const others = players.slice(side,side+5).filter(p=>p!==me)
  const foes = players.slice(5-side,10-side)
  const lane = foes.find(p=>me.role && p.role===me.role && p.hero)
  return {
    owner:me, allies:signals(db,others), enemy:signals(db,foes),
    opponent:lane && signals(db,[lane]),
    wounds:[me,...others].some(p=>p.minors?.includes('festering-wounds') && db.heroes.get(p.hero)?.tags.includes('cc')),
  }
}

// Evaluate purchases and the outgoing item against the same retained gear.
function evaluateItems(db, team, slot = -1) {
  const {owner,allies,enemy,opponent,wounds} = team
  const outgoing = owner.items[slot]
  const me = slot < 0 ? owner : {...owner, items:owner.items.map((id,i)=>i===slot ? '' : id)}
  const hero = db.heroes.get(me.hero)
  const build = hero?.build ?? db.strategy.roleBuild[me.role]
  const core = db.strategy.core[build] ?? []
  const impact = itemImpact(db,me,enemy)
  const owned = signals(db, [{...me, hero: ''}])
  const finished = signals(db, [{...me, hero: '', eternal: '',
    items: me.items.filter(id => db.items.get(id)?.tier === 'complete')}])
  const candidates = []
  for (const entry of db.items.values()) {
    const held = entry.id === outgoing
    const index = core.indexOf(entry.id)
    if (!held) {
      if (!isCandidate(db, me, entry)) continue
      // Sparse data (unknown hero or no scaling) only supports class priors.
      if (!impact && build && !entry.builds.includes(build) && index < 0) continue
      if (slot < 0 && duplicateCounter(entry,finished)) continue
    }
    const has = tag => entry.tags.includes(tag)
    const delta = impact?.impact(entry)
    const prior = index < 0 ? 0 : (core.length - index) * 0.6
    let base = delta ? delta.score + prior*0.3 : prior
    const relevance = delta ? Math.min(1,0.18 + delta.score/5) : 1
    const answers = []
    function add(key, weight, reason, kind = 'Counter') {
      answers.push({key, weight:weight*relevance, reason, kind})
    }
    const alternate = alternateFit(db,me,entry.id)
    if (alternate) {
      const weight = me.role === 'Support' ? 0.6 : hero.tags.includes('poke') ? 2 : 1
      add('alternative', weight*alternate.priority, alternate.reason, 'Synergy')
    }
    for (const [threat, response, weight, action] of reactions) {
      if (!has(response)) continue
      const source = enemy(threat)
      if (!source.count || (slot>=0 && threat==='scaling')) continue
      if (finished(response).count && !held) continue
      if (response === 'antiheal' && entry.id === 'tainted-guard' && !enemy('attacks').count) continue
      if (response === 'antiheal' && entry.id === 'tainted-bastion' && !enemy('magical').count) continue
      const share = response==='physicalPen' ? impact?.physical : response==='magicPen' ? impact?.magical : 1
      if (share===0) continue
      const overlap = ['antiheal','antiShield'].includes(response) && allies(response).count
      const direct = opponent?.(threat)
      const strength = weight + Math.min(source.count - 1, 3) * 1.6 + (source.gear ? 2 : 0) + (direct?.count ? 1.5 : 0)
      const preferred = db.strategy.antiheal[build] === entry.id && response === 'antiheal' ? 1 : 0
      const covered = overlap ? 0.2 : response==='antiheal' && wounds ? 0.45 : 1
      add(response, (strength + preferred) * covered * (share??1), `${action} vs ${direct?.label??source.label}.`)
    }
    if (has('shred') && allies('physical').count && has('physical')) {
      add('shred', 4.5, `Soften targets for ${allies('physical').label}.`, 'Synergy')
    }
    if (entry.id === 'marshal' && allies('attacks').count) {
      add('attacks', 6, `Speed up attacks for ${allies('attacks').label}.`, 'Synergy')
    }
    if ((has('peel') || (has('shield') && build === 'enchanter')) && allies('attacks').count) {
      add('peel', 4, `Protect ${allies('attacks').label} while they attack.`, 'Synergy')
    }
    if (has('burst') && allies('cc').count) {
      add('burst', 4, `Follow up on control from ${allies('cc').label}.`, 'Synergy')
    }
    for (const [signal, effect, text] of synergies) {
      if (has(effect) && owned(signal).count && !finished(effect).count) {
        add(effect, 3.8, `${text} with ${owned(signal).label}.`, 'Synergy')
      }
    }
    if (!delta && hero?.tags.includes('attacks') && has('onHit')) base += 0.6
    if (hero?.tags.includes('poke') && has('haste')) base += 0.5
    answers.sort((a, b) => b.weight - a.weight)
    const best = answers[0] ?? {kind: 'Core', key: '', reason: entry.hint, weight: 0}
    const bonus = new Set(answers.map(x => x.key)).size
    candidates.push({entry, ...best, answers, fit:delta?.fit, base, score: base + best.weight + Math.min(3, bonus) * 0.45})
  }
  return candidates
}

function duplicateCounter(entry,finished) {
  return entry.tags.some(tag => ['antiheal','antiShield','antiCrit','physicalPen','magicPen'].includes(tag) && finished(tag).count)
}

const answerNames = {
  antiheal:'anti-heal', antiShield:'anti-shield', antiCrit:'crit protection',
  antiAttack:'basic attack protection', physicalPen:'physical penetration', magicPen:'magic penetration',
  antiHealth:'damage against high HP', cleanse:'cleanse', tenacity:'tenacity', peel:'peel',
  shield:'shielding', heal:'sustain', armor:'physical armor', magicResist:'magical armor'
}

// Compare coverage left after a sale. Count each answer once, even if several
// enemies trigger it. Core and synergy weights help choose between similar slots.
function contribution(pick,retained) {
  const unique = new Map()
  for (const answer of pick.answers) {
    if (answer.kind==='Counter' && !retained(answer.key).count && !unique.has(answer.key)) unique.set(answer.key,answer)
  }
  const synergy = pick.answers.find(a=>a.kind==='Synergy')
  const complete = pick.entry.tier==='complete'
  // A cleanse and tenacity both answer the same threat. Do not count
  // crowd control twice just because one purchase provides both effects.
  let counters = 0
  for (const [key,answer] of unique) {
    if (key==='tenacity' && unique.has('cleanse')) continue
    counters += answer.weight
  }
  const value = complete ? pick.base + (synergy?.weight ?? 0) + counters : 0
  return {unique,value}
}

function swapOptions(db,team) {
  const me = team.owner
  const equipped = signals(db,[{...me,hero:'',eternal:'',items:me.items.filter(id=>db.items.get(id).tier==='complete')}])
  const swaps = new Map()
  for (const [slot,id] of me.items.entries()) {
    const choices = evaluateItems(db,team,slot)
    const old = choices.find(c=>c.entry.id===id)
    const retained = signals(db,[{...me,hero:'',items:me.items.filter((item,i)=>i!==slot && db.items.get(item).tier==='complete')}])
    const current = contribution(old,retained)
    for (const pick of choices) {
      if (pick===old || me.items.includes(pick.entry.id) || old.entry.evolvesFrom===pick.entry.id ||
          duplicateCounter(pick.entry,equipped)) continue
      const next = contribution(pick,retained)
      const gained = [...next.unique.values()].filter(a=>!current.unique.has(a.key))
      const lost = [...current.unique.keys()].filter(k=>!next.unique.has(k)).map(k=>answerNames[k])
      const gain = next.value-current.value
      const component = old.entry.tier!=='complete'
      const protectedItem = old.entry.evolvesFrom || losesProgress(me,slot,pick.entry.id)
      const recommend = !protectedItem && !lost.length && gain>0 && (component || gained.length>0)
      const option = {slot,old:old.entry,gain,lost,component,protectedItem:Boolean(protectedItem),recommend,
        reason:gained[0]?.reason ?? pick.reason,kind:gained[0]?.kind ?? pick.kind,key:gained[0]?.key ?? pick.key}
      if (!swaps.has(pick.entry.id)) swaps.set(pick.entry.id,{...pick,swaps:[]})
      swaps.get(pick.entry.id).swaps.push(option)
    }
  }
  for (const pick of swaps.values()) {
    pick.swaps.sort((a,b)=>Number(b.recommend)-Number(a.recommend) || Number(b.component)-Number(a.component) ||
      a.lost.length-b.lost.length || b.gain-a.gain || a.slot-b.slot)
    const best=pick.swaps[0]
    pick.swap=best.recommend ? best : null
    // A replacement needs the net changes from the detail view. Its
    // retained-gear comparison would overstate gains on the summary card.
    pick.fit=undefined
    pick.reason=best.reason
    pick.kind=best.kind
    pick.key=best.key
    pick.score=Math.max(0,best.gain)
  }
  return [...swaps.values()]
}

// Keep recent read-only shortlists while changing filters, editing the fight,
// or revisiting a plan. The exact roster and seat form the key. Each catalogue
// has its own cache, and even in-place edits to gear or a role miss the cache.
const shortlists = new WeakMap()

// Compare the entire build, including the cost of the item leaving each slot.
// The same purchase can be worthwhile in one slot and a downgrade in another.
// Never change the cached Best match list or the planner's search order.
function byGoal(picks, goal, free) {
  const priority = (a,b) => Number(!!b.recommend)-Number(!!a.recommend) || b.goal.gain-a.goal.gain
  return picks.map(pick=>{
    if (free>=0) return {...pick,goal:goal.evaluate(free,pick.entry)}
    const swaps=pick.swaps.map(option=>{
      const delta=goal.evaluate(option.slot,pick.entry)
      // Changes below one displayed unit stay comparisons.
      const recommend=delta.gain>=1 && !option.protectedItem && !option.lost.length
      return {...option,goal:delta,recommend}
    }).sort((a,b)=>priority(a,b) || a.slot-b.slot)
    const best=swaps[0]
    return {...pick,swaps,swap:best.recommend?best:null,goal:best.goal,kind:best.kind,reason:best.reason}
  }).sort((a,b)=>Number(!!b.swap)-Number(!!a.swap) || b.goal.gain-a.goal.gain || rank(a,b))
}

export function suggestItems(db, match, seat = 0, goalOrder, recorded = match.players[seat]) {
  if (!Number.isInteger(seat) || !match.players[seat]) return []
  const goal = goalOrder && itemGoal(db,match,seat,goalOrder)
  if (goal) return byGoal(suggestItems(db,match,seat,undefined,recorded),goal,match.players[seat].items.indexOf(''))
  const role = seat === 0 ? match.role : scoreboardMatch(db,match).players[seat].role
  const deferred = deferManta(db,recorded,role)
  const key = JSON.stringify([seat,match.view,match.role,match.players,match.fight?.minute,deferred])
  if (!shortlists.has(db)) shortlists.set(db,new Map())
  const recent = shortlists.get(db)
  if (recent.has(key)) return recent.get(key).slice()
  const team = perspective(db,match,seat)
  const full = team.owner.items.every(Boolean)
  const pool = full ? swapOptions(db,team) : evaluateItems(db,team)
  const candidates = deferred ? pool.filter(pick=>pick.entry.id!=='manta-scythe') : pool
  if (!full) {
    const early = earlyPurchases(db, team.owner, match.fight?.minute)
    for (const pick of candidates) {
      const timing = early(pick.entry)
      if (!timing) continue
      // A damaging alternate is also the trigger that evolves Alternator.
      // Keep that synergy when weighting the time left to use it.
      const fit = pick.key === 'alternative' ? pick.score : pick.base
      pick.score = Math.max(pick.score, fit + 8.25 * timing)
      pick.early = true
    }
  }
  // Lead with different answers instead of filling the list with one effect.
  const seen = new Set()
  const order = (a,b) => Number(!!b.swap)-Number(!!a.swap) || rank(a,b)
  const sorted = candidates.sort(order)
  for (const pick of sorted) {
    if (pick.key && seen.has(pick.key)) pick.score *= 0.28
    seen.add(pick.key)
  }
  if (recent.size>=8) recent.delete(recent.keys().next().value)
  recent.set(key, sorted.sort(order))
  return sorted.slice()
}
