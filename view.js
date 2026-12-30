import { growthNote } from './stacking.js'
import {stackNote} from './stacking.js'
import {abilityText} from './controls.js'
import {adviceSeat,buildContext} from './build-context.js'
import {profileGuide} from './profile-guide.js'
import {buildTools} from './build-view.js'
import {owner,potionChoices} from './match.js'
import {scoreboard} from './scoreboard.js'
import {scoreboardMatch} from './lanes.js'
import {potionAmounts,potionDuration} from './potions.js'
import {crestResults,crestSearch} from './crests.js'
import {draftCounters, heroPicks, rankedSuggestions} from './counter-picks.js'
import {faction} from './ranked.js'
import {rankedOrder} from './ranked-view.js'
import {currentForm,rateBadge,rateSource,suggestedBans} from './ranked-form.js'
import {fightPanel} from './fight-view.js'
import {assembly} from './recipes.js'
import {deferManta,earlyPurchases} from './item-growth.js'
import {itemFit} from './item-fit.js'
import {goalLabels,itemGoal} from './item-goals.js'
import {quickHeader,quickTile} from './quick-shop.js'
import {choiceButton,names} from './choices.js'
import {against} from './targets-view.js'
import {progress} from './loadout.js'
import {loadout,killsPanel} from './loadout-view.js'
import {tiers,defaultTier,shopFor,shopFilters, accepts, sortedPicks, compareItems, itemBonuses, hasteSearch,isGoal,goalDelta} from './shop.js'
import {modes, roles, teamName, blocked, conflicts, searchText} from './match.js'
import {suggestItems} from './advice.js'
import {icon} from './icons.js'
import {esc, selected, title, control, art, stackDescription} from './ui.js'
import { buildStats } from './stats.js'
import {calculate} from './scaling.js'
import {abilityChanges, gearEffects} from './ability-view.js'
import {profile, changes, inventory, levelSelect, recentChanges, who, estimate} from './profile.js'
import { preview, stats } from './stats-view.js'

const roleButton = (role, current) => `<button data-role="${role}" ${selected(role === current)}>${icon(role, 26)}<span>${role}</span></button>`

export function toolbar(m, active = m.view) {
  return `<nav aria-label="Sections">${['Draft', 'In game', 'Heroes'].map(v =>
      `<button data-view="${v}" ${selected(active === v)}>${icon(v === 'Heroes' ? 'user' : v, 21)}${v}</button>`).join('')}
      <button data-view="Icons" ${selected(active === 'Icons')}>${icon('grid',21)}Icons</button></nav>
    <label class="mode">
      ${choiceButton('Game mode','id="mode"',names(modes),m.mode)}
    </label>`
}

function team(db, m, side) {
  const ranked = m.mode === 'Ranked'
  const color = ranked && faction(m,side)
  const start = side * 5
  const players = m.players.slice(start, start + 5)
  const bans = m.bans.slice(side * 2, side * 2 + 2).map((id, i) => {
    const row = db.heroes.get(id)
    const label = `${teamName[side]} ban ${i + 1}${row ? ` · ${row.name}` : ''}`
    return `<button data-ban="${side * 2 + i}" class="ban" title="${esc(label)}" aria-label="${esc(label)}">
      ${row ? art(row) : icon('ban', 18)}</button>`
  }).join('')
  const picks = players.map((_, i) => {
    const n = ranked ? m.pickOrder[start+i] : start+i
    const p = m.players[n]
    const hero = db.heroes.get(p.hero)
    const who = n === 0 ? 'You' : side ? `Enemy ${n-4}` : `Ally ${n}`
    const label = [who, hero?.name].filter(Boolean).join(' · ')
    const countChoices = hero ? progress(db,p) : 0
    const slot = `<button class="slot ${hero ? 'picked' : ''} ${!n ? 'mine' : ''}" data-seat="${n}" aria-label="${esc(label)}"
      ${ranked ? `aria-description="Team pick ${i+1}. Use left or right arrow to swap."` : ''}>
      ${hero ? art(hero) : icon('plus', 25)}
      ${hero || !n ? `<span class="seat-name">${esc(hero?.name || who)}</span>` : ''}
    </button>`
    const position = ranked && !side ? `<button data-position="${i+1}" ${selected(n===0)}
      aria-label="Take team pick ${i+1}" aria-description="${esc(hero?.name || who)}">${i+1}${n===0?'<b>You</b>':''}</button>` : ''
    return `<div class="draft-seat" ${ranked?`data-order-seat="${n}"`:''}>${position}${slot}${hero ?
      `<button class="draft-setup" data-setup="${n}" aria-pressed="${m.draftSeat===n}" aria-label="Edit ${esc(hero.name)} draft choices, ${countChoices} of 4 selected">
        ${countChoices===4 ? '<span class="gain">Ready</span>' : `${countChoices}/4`}${icon('down',12)}</button>` : ''}</div>`
  }).join('')
  return `<section class="team ${side ? 'enemy' : 'allies'}" ${color?`data-side="${color}"`:''}>
    <div class="row"><h2>${icon(side ? 'enemy' : 'allies', 21)}${color ? `${color} · ${side?'Enemy':'You'}` : teamName[side]}</h2>
      <span class="count">${players.filter(p => p.hero).length}/5</span>
      ${ranked ? `<div class="bans"><small>Bans</small>${bans}</div>` : ''}
    </div>
    ${ranked && !side ? '<p class="swap-tip">Tap your number. Drag to swap.</p>' : ''}
    <div class="slots">${picks}</div>
  </section>`
}

function potionField(db, p, level) {
  if (p.role==='Jungle') return '<span class="role-control">Hunt · no potion</span>'
  const amounts = (divine) => {
    const {health,mana} = potionAmounts(level,divine)
    const extra = mana && db.heroStats[p.hero]?.base.mana ? ` + ${Math.round(mana)} mana` : ''
    return `${Number.isInteger(health)?'':'≈'}${Math.round(health)} HP${extra} over ${potionDuration}s`
  }
  return `<div class="role-control"><span>Potion</span>
    ${choiceButton('Potion charges','data-potion',potionChoices,p.potion,{
      refillable:`Refillable · ${amounts(false)}`,
      divine:`Divine · 250g · ${amounts(true)}`,
      none:'Unavailable'
    })}
  </div>`
}

function equipment(db, m, recent) {
  const n = m.active
  const p = m.players[n]
  const hero = db.heroes.get(p.hero)
  const automatic = p.suggestedLane ? `Auto · ${p.role}` : hero ? 'Auto' : 'Unknown'
  const selectedRole = n===0 ? m.role : p.suggestedLane ? '' : p.role
  return `<section class="equipment ${n < 5 ? 'allies' : 'enemy'}">
    <div class="row">
      <h2>${esc(hero ? `${hero.name} · ${who(n)}` : who(n))}</h2>
      ${control(hero ? 'Change hero' : 'Add hero', 'editHero')}
    </div>
    <div class="build-level">${hero ? levelSelect(p) : ''}<div class="role-control"><span>${hero?'Role':'Scoreboard role'}</span>
      ${choiceButton('Scoreboard role','data-score-role',n===0?names(roles):{'':automatic,...names(roles)},selectedRole)}
    </div>${hero ? potionField(db,p,m.fight.peak ? 18 : p.level) : ''}</div>
    ${inventory(db, p)}
    ${buildTools(db,p,control('Stats & abilities', 'profile'))}
    ${loadout(db,p,n,false,true,m.layout)}
    ${killsPanel(db,p)}
    ${recentChanges(recent)}
  </section>`
}

function earlyLabel(id) {
  return `<span class="early-buy">Buy early · ${esc(growthNote(id))}</span>`
}

function goalContext(order, goal) {
  if (!goal) return ''
  const metric = order === 'sustain' ? ' (HP/s)' : ''
  return `<p class="goal-context">${esc(goalLabels[order])}${metric} · Estimate · ${esc(goal.context)}</p>`
}

export function itemPicks(db, m) {
  const seat = adviceSeat(m)
  const subject = owner(m,seat)
  const name = db.heroes.get(subject.hero)?.name
  const context = buildContext(db,m,seat)
  const shop = shopFor(m,'suggested',seat)
  const all = suggestItems(db,context.match,context.seat,shop.order)
  const picks = sortedPicks(db,all,shop)
  const full = subject.items.every(Boolean)
  const heading = full ? `Swaps for ${name || m.role}` : name ? `Items for ${name}` : `${m.role} items`
  const recommended = picks.filter(pick=>pick.swap)
  const shortlist = recommended.length ? recommended : picks
  const shown = m.showAll ? picks : shortlist.slice(0,6)
  const guidance = !all.some(p=>p.swap) ? 'Keep your build. No clear upgrade for this matchup. These are comparisons only.' :
    recommended.length ? 'Tap a swap to compare it with the current build.' :
    'No recommended swaps match these filters. Clear the filters to see suggested replacements.'
  return `<section class="suggest">
    <div class="row">${title('shop', heading)}
    ${seat && m.view!=='Heroes' ? control('Your build', 'mine') : ''}</div>
    ${full && picks.length ? `<p class="note" data-full-build ${recommended.length?'':'data-keep'}>${guidance}</p>` : ''}
    <details class="advice-filters" ${shop.bonus || shop.kind && shop.kind!=='all' || shop.order && shop.order!=='best' ? 'open':''}>
      <summary>${icon('filters',14)} Sort & filter</summary>${shopFilters(db,'suggested',shop,!!name,profileGuide(db,context))}
    </details>
    ${goalContext(shop.order,picks[0]?.goal)}
    ${!picks.length ? '<p class="reason">No suggestions match. Clear the filters or choose an inventory slot to browse all items.</p>' : ''}
    <div class="items">${shown.map(({entry, reason, kind, swap, swaps, fit, goal, early}) => `
      <button class="item-card" data-details="${entry.id}">
        ${art(entry)}
        <span class="item-text"><span class="item-meta">${goal ? goalDelta(goal) : `<small class="${kind}">${kind}</small>`}<span class="cost">${icon('coin', 14)}${entry.cost}</span></span>
        <strong>${esc(entry.name)}</strong>
        ${full ? `<span class="swap-label ${swap?'':'compare-only'}">${swap ? `Replace #${swap.slot+1} · ${esc(swap.old.name)}` : goal ? `Compare only · #${swaps[0].slot+1}` : 'Compare only'}</span>` : ''}
        ${early ? earlyLabel(entry.id) : ''}<span class="reason">${abilityText(goal ? entry.hint : reason,m.layout)}${!goal && fit && fit!==reason ? ` ${esc(fit)}`:''}</span></span>
      </button>`).join('')}
    </div>
    ${picks.length>Math.min(6,shortlist.length) ? control(m.showAll?'Show shortlist':`Show all ${picks.length}${full?' comparisons':' suggestions'}`,'moreItems') : ''}
  </section>`
}

export function render(db, m, recent) {
  if (m.view === 'Heroes') return profile(db, m, recent, itemPicks(db,m))
  const draft = m.view === 'Draft'
  const board = scoreboardMatch(db,m)
  const ranked = draft && m.mode === 'Ranked'
  const mine = db.heroes.get(m.players[0].hero)
  return (draft ? `<section class="roles" aria-label="Your role"><h2>Your role</h2>
      <div class="role-options">${roles.map(role => roleButton(role, m.role)).join('')}</div></section>` : '') +
    (ranked ? rankedOrder(m) : '') +
    (draft ? `<div class="teams ${ranked ? 'ranked' : ''}">${team(db, m, 0)}${ranked?'':'<span class="vs" aria-hidden="true">VS</span>'}${team(db, m, 1)}</div>` : scoreboard(db,board)) +
    (ranked ? '' : fightPanel(db,board)) +
    (draft ? draftCounters(db,m) : '') +
    (draft ? buildTools(db,m.players[m.draftSeat])+loadout(db,m.players[m.draftSeat],m.draftSeat,true,false,m.layout) : equipment(db, board, recent)) +
    (ranked ? fightPanel(db,board) : '') +
    (draft && !ranked && !mine ? heroPicks(db, m) : '') +
    (!draft || mine || m.players.some(p => p.hero || p.crest || p.eternal || p.items.some(Boolean)) ? itemPicks(db, board) : '')
}

export function dialogHead(text) {
  return `<div class="row dialog-head"><h2 id="dialog-title">${esc(text)}</h2>
    <button class="quiet" data-do="close" aria-label="Close">${icon('close')}</button></div>`
}

function comparison(db,p,layout,slot,id,before,skills,consumed) {
  return changes(preview(db,p,slot,id,before,consumed)) + abilityChanges(db,p,slot,id,skills,consumed,layout)
}

function recipePanel(db,p,layout,entry,plan,before,skills) {
  const {id}=entry
  const recipe = db.recipes[id]
  if (!recipe?.parts.length) return ''
  const parts = recipe.parts.map(key=>db.items.get(key))
  const cost = gold => `<span class="cost">${icon('coin',14)}${gold} gold</span>`
  const used = plan?.consumed.map(i=>`#${i+1} ${esc(db.items.get(p.items[i]).name)}`).join(', ')
  return `<details class="recipe" data-recipe="${id}">
    <summary>${icon('down',15)}Tier ${recipe.tier} recipe
      ${plan ? `<strong>Assemble · ${plan.remaining} gold</strong>` : `<span>${parts.length} ${parts.length===1?'part':'parts'} + ${recipe.fee} gold</span>`}
    </summary>
    ${plan ? `<p>Uses ${used}. Places ${esc(entry.name)} in slot ${plan.slot+1}.</p>
      ${comparison(db,p,layout,plan.slot,id,before,skills,plan.consumed)}
      <button class="primary" data-assemble="${id}">Assemble ${esc(entry.name)} · ${plan.remaining} gold</button>` : ''}
    <div class="ingredients">
      ${parts.map(part=>`<div>${art(part)}<span>${esc(part.name)}</span>${cost(part.cost)}</div>`).join('')}
      <div>Combine fee ${cost(recipe.fee)}</div>
    </div>
  </details>`
}

export function picker(db, m, target) {
  const {type, seat, slot, fast} = target
  const p = fast ? m.players[seat] : against(db,m,seat)
  const hero = db.heroes.get(p.hero)
  const isHero = type === 'hero' || type === 'ban' || type === 'browse'
  const gear = type === 'item' || type === 'crest'
  const fields = {
    browse: ['Browse heroes'],
    ban: [`${teamName[Math.floor(seat / 2)]} · Ban ${seat % 2 + 1}`, db.heroes.get(m.bans[seat])],
    hero: [seat === 0 ? 'Your hero' : (seat < 5 ? `Ally ${seat}` : `Enemy ${seat - 4}`), hero],
    eternal: ['Eternal', db.eternals.get(p.eternal)],
    crest: ['Crest', db.items.get(p.crest)],
    item: [`Item ${slot + 1}`, db.items.get(p.items[slot])]
  }
  const [label, current] = fields[type]
  const prefix = isHero ? '' : `${hero?.name || (seat === 0 ? 'You' : seat < 5 ? `Ally ${seat}` : `Enemy ${seat - 4}`)} · `
  const menu = isHero ? ['All', ...roles] : type === 'item' ? tiers : []
  const shop = gear ? shopFor(m,type,seat) : {}
  const guide = type==='item' && hero ? profileGuide(db,buildContext(db,m,seat)) : undefined
  const active = type==='item' ? shop.tier ?? defaultTier : 'All'
  const placeholder = isHero ? 'Search heroes' : type === 'eternal' ? 'Search Eternals' : type === 'crest' ? 'Search crests' : 'Search items or effects'
  const search = `<label class="search">${icon('search')}<input type="search" autocapitalize="off" autocomplete="off" spellcheck="false"
      aria-label="${placeholder}" placeholder="${fast?'Search':placeholder}" id="query" maxlength="120" value="${esc(shop.query ?? '')}"></label>`
  const chips = menu.length ? `<div class="chips ${type==='item'?'tiers':''}">${menu.map(f => `<button data-filter="${f}" ${selected(f === active)}>${f}</button>`).join('')}</div>` : ''
  if (fast) {
    const filtered = shop.bonus || shop.build || (shop.order && shop.order!=='fit')
    return `<div class="picker-controls">
        ${quickHeader(db,m,target)}
        <div class="quick-filters">
          <div class="quick-tools">${search}
            <button data-quick-filter aria-label="Filters" aria-expanded="${!!target.filters}" aria-controls="quick-filters" class="${filtered?'filtered':''}">${icon('filters',16)} Filters</button>
            <button data-quick-mode ${slot<0?'disabled':''}>Details</button>
          </div>
          <div id="quick-filters" ${target.filters?'':'hidden'}>${shopFilters(db,type,shop,!!hero,guide)}</div>
          ${chips}
        </div>
      </div>
      <div id="options" class="quick-grid"></div>`
  }
  const heading = target.session ? `<div class="row dialog-head">
      <button class="link" data-quick-mode>${icon('grid',17)}Quick</button>
      <h2 id="dialog-title">${esc(prefix + label)}</h2>
      <button class="quiet" data-do="close" aria-label="Close">${icon('close')}</button></div>` : dialogHead(prefix + label)
  return '<div class="picker-controls">' + heading +
    (gear ? estimate(db, p) : '') +
    (current ? `<div class="current">${art(current, type)}<span><strong>${esc(current.name)}</strong>
      <span class="reason">${esc(current.hint)}</span></span>
      <button class="remove" data-value="">Remove</button>
      ${gear ? `<span class="removal">If removed${comparison(db,p,m.layout,slot ?? type,'')}</span>` : ''}</div>` : '') +
    `<div class="filters">${search}
    ${gear ? shopFilters(db,type,shop,!!hero,guide) : ''}
    ${chips}
    </div></div><div id="options" class="${isHero ? 'tiles' : 'list'}"></div>`
}

export function results(db, match, target, query, filter, shop = {}) {
  const {type, seat, slot} = target
  const m = type==='item' ? scoreboardMatch(db, match) : match
  const hero = type === 'hero' || type === 'ban' || type === 'browse'
  const entries = hero ? db.heroes : type === 'eternal' ? db.eternals : db.items
  const terms = query.toLowerCase().split(/\s+/).map(searchText).filter(Boolean)
  const rows = []
  const p = target.fast ? m.players[seat] : against(db,m,seat)
  const gear = type === 'item' || type === 'crest'
  const context = type==='item' && isGoal(shop.order) && slot>=0 && buildContext(db,m,seat)
  const goal = context && itemGoal(db,context.match,context.seat,shop.order)
  const buyer = seat===0 && p.hero ? {...p,role:m.role} : p
  const fit = type==='item' && (!shop.order || shop.order==='fit' || (!goal && isGoal(shop.order)))
    ? itemFit(db,buyer) : null
  // Keep the tap grid stable across rapid edits, including a switch to another
  // player and back. The next session uses the latest recorded purchases.
  const opening = target.fast && target.session?.[seat]?.[0]?.previous
  const inventory = opening ? {...buyer,items:opening.items} : buyer
  const buying = opening ? !opening.items[opening.slot] : slot>=0 && !p?.items?.[slot]
  const early = type==='item' && buying && (fit || goal)
    ? earlyPurchases(db,inventory,m.fight.minute) : null
  const deferred = type==='item' && deferManta(db,inventory)
  const haste = gear && hasteSearch(terms.join(''))
  const before = gear && !target.fast ? buildStats(db, p) : null
  const skills = before ? calculate(db, p, before) : null
  for (const entry of entries.values()) {
    if (type === 'item' && entry.tier === 'crest') continue
    if (type === 'crest' && entry.tier !== 'crest') continue
    if (gear && !accepts(db,entry,shop)) continue
    const flex = hero && filter==='Support' && ['wraith','gadget','gideon'].includes(entry.id)
    if (filter !== 'All') {
      if (hero && !entry.roles.includes(filter) && !flex) continue
      if (type==='item' && filter!=='Evolved' && filter!==`Tier ${db.recipes[entry.id]?.tier}`) continue
      if (filter === 'Evolved' && !entry.evolvesFrom) continue
    }
    const name = terms.length ? searchText(entry.name) : ''
    const named = terms.every(s => name.includes(s))
    if (!named || haste) {
      if (hero) continue
      const keys = gear ? itemBonuses(db,entry.id) : []
      // Mentions of a refund don't establish a haste grant.
      if (haste && !keys.includes(haste)) continue
      const bonuses = keys.map(key => stats[key])
      const effects = gear ? db.modifiers[entry.id]?.flatMap(e => [e.name,e.text]) ?? [] : []
      const growth = gear && stackNote(entry.id)
      const searchable = `${name} ${searchText([entry.hint, ...entry.tags, ...bonuses, ...effects,growth ? `stacking stacks ${growth}` : '',type==='crest'?crestSearch(db,entry):''].join(' '))}`
      if (!terms.every(s => searchable.includes(s))) continue
    }
    const late = deferred && entry.id==='manta-scythe'
    const priority = (fit || goal) && !named ? 1 : late && (fit || goal) ? 2 : 0
    const delta = goal && !conflicts(db,p,entry,slot) && p.items[slot]!==entry.id && goal.evaluate(slot,entry)
    const timing = early && !conflicts(db,inventory,entry,slot) ? early(entry) : 0
    const gain = goal ? delta ? delta.gain : -Infinity : fit ? fit(entry) + 8 * timing : 0
    if (target.fast) {
      rows.push({entry, content:quickTile(entry,delta), score:priority, gain})
      continue
    }
    const unavailable = type === 'browse' ? '' : hero ? blocked(m, entry.id, seat, type === 'ban') :
      type==='item' && p.hero==='phase' && entry.id==='warp-stream' ? 'Unavailable to Phase' :
      type === 'item' && conflicts(db, p, entry, slot) ? 'Already equipped or conflicts' : ''
    const note=unavailable || (flex?'Flex support':'')
    const attrs = `data-value="${entry.id}" ${unavailable ? 'disabled' : ''}${gear ? stackDescription(entry.id) : ''}`
    const plan = type==='item' ? assembly(db,p,entry.id,slot) : null
    const previewHtml = gear && !unavailable ? comparison(db,p,m.layout,slot ?? type,entry.id,before.total,skills) : ''
    const pick = hero ?
      `<button ${attrs}>${art(entry)}<strong>${esc(entry.name)}</strong>${note ? `<small>${esc(note)}</small>` : ''}</button>` :
      `<button ${attrs}>${art(entry, type)}<span><strong>${esc(entry.name)}</strong>${goalDelta(delta)}${timing ? earlyLabel(entry.id) : ''}${late ? '<span class="early-buy">Support · Leave siege minions and camp leaders to teammates. Consider this for your last item.</span>' : ''}<span class="reason">${abilityText(unavailable || entry.hint,m.layout)}</span></span>
        ${entry.cost ? `<span class="cost">${icon('coin', 14)}${entry.cost}</span>` : ''}
        ${plan ? `<small class="single-slot">Edit slot ${slot+1} only</small>` : ''}
        ${previewHtml}</button>`
    const recipe = type==='item' ? recipePanel(db,p,m.layout,entry,plan,before.total,skills) : ''
    const content = recipe ? `<div class="shop-row">${pick}${recipe}</div>` : pick
    rows.push({entry, content, preview:previewHtml, gain, score: gear ? priority : (unavailable ? 4 : 0) + (terms.length && !name.includes(terms.join('')) ? 2 : 0)})
  }
  if (type==='crest') return crestResults(db,p,rows,shop,query)
  const compareRows = (a,b) => a.score - b.score || b.gain - a.gain || compareItems(a.entry,b.entry,shop.order)
  const form = hero && m.view==='Draft' ? currentForm(db,m) : null
  const banning = type==='ban'
  const personal = type==='hero' && seat===0 && (m.firstPick || form)
  if ((banning || personal) && m.view==='Draft' && !terms.length && filter==='All') {
    const picks = banning ? suggestedBans(db,m) : rankedSuggestions(db,m)
    if (picks.length) {
      // Retain a single button per hero. A filter or search restores the normal sort.
      const ids = picks.map(({entry})=>entry.id)
      return `<p class="quick-title">${banning ? 'Suggested bans' : `Suggested for ${m.role}`}</p>
        ${rateSource(form,banning)}
        <div class="quick-picks">${picks.map(({entry})=>
          `<button data-value="${entry.id}">${art(entry)}<strong>${esc(entry.name)}</strong>${rateBadge(form,entry.id)}</button>`).join('')}</div>
        <p>Other heroes</p>${rows.filter(row=>!ids.includes(row.entry.id)).sort(compareRows).map(row=>row.content).join('')}`
    }
  }
  if (!rows.length) return '<p>No matches. Try another name or filter.</p>'
  return goalContext(shop.order,goal) + rows.sort(compareRows).map(row => row.content).join('')
}

function compareSwap(db,p,layout,id,option,first) {
  const {slot,old,lost,protectedItem,component}=option
  const highlight=first && option.recommend
  const message = lost.length ? `Lose ${lost.join(', ')}.` :
    protectedItem ? 'Selling gives up an evolution or earned stacks.' :
    component ? 'This slot holds unfinished gear.' :
    highlight ? 'Keeps your other counters for the recorded threats.' : ''
  return `<details class="swap-option ${highlight?'preferred':''}" ${first?'open':''}>
    <summary>${art(old)}<span>${highlight?'<small>Suggested swap</small>':''}
      <strong>#${slot+1} · ${esc(old.name)}</strong>
      ${goalDelta(option.goal)}
      ${message?`<span class="reason ${lost.length || protectedItem?'loss':''}">${esc(message)}</span>`:''}
    </span>${icon('down',16)}</summary>
    <div class="tradeoff"><span class="reason">You give up · ${esc(old.hint)}</span>
      ${comparison(db,p,layout,slot,id)}
      <button class="${highlight?'primary':'secondary'}" data-buy="${slot}">Replace ${esc(old.name)}</button>
    </div>
  </details>`
}

export function details(db, m, id, seat=adviceSeat(m)) {
  const context = buildContext(db,m,seat)
  const {order} = shopFor(m,'suggested',seat)
  const {entry, reason, kind, swaps, swap, goal, early} = suggestItems(db,context.match,context.seat,order).find(r => r.entry.id === id)
  const p = against(db,m,seat)
  const add=seat===0 ? 'Add to your build' : seat==='trial'?'Add to test build':`Add to ${esc(db.heroes.get(p.hero).name)}`
  const free = p.items.indexOf('')
  const plan = assembly(db,p,id)
  const action = free >= 0 ? `${comparison(db,p,m.layout,free,id)}<button class="primary" data-buy="${free}">${icon('plus')}${plan?'Add without using parts':add}</button>` :
    `<p class="swap-explainer">${swap ? `Compare this swap with keeping your build.${swaps.length>1 ? ' Other slots are listed below.' : ''}` :
        'Comparison only. There’s no clear reason to sell an item for this one.'} Prices exclude resale gold.</p>
    ${swaps.map((option,i)=>compareSwap(db,p,m.layout,id,option,i===0)).join('')}`
  return `${dialogHead(entry.name)}<div class="info"><div class="current">${art(entry)}<span><span class="cost">${icon('coin', 16)}${entry.cost} gold</span>
    <p>${abilityText(entry.hint,m.layout)}</p></span></div>
    ${early ? earlyLabel(id) : ''}${goalContext(order,goal)}${goal && free>=0 ? goalDelta(goal) : ''}
    ${goal || kind === 'Core' ? '' : `<p><b>${kind}</b> · ${esc(reason)}</p>`}${gearEffects(db,[id],'Item effects',m.layout)}${estimate(db, p)}${recipePanel(db,p,m.layout,entry,plan)}${action}</div>`
}
