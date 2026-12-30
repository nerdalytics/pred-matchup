import {abilityText,keycap,layoutPicker,mouseKeys} from './controls.js'
import {rankLimit, startingRank} from './skill-points.js'
import {stanceSource} from './stance-timing.js'
import { fightRanks } from './skill-order.js'
import {choiceButton,numbers} from './choices.js'
import {movementChanges,skillTravel} from './movement.js'
import {esc, art, title} from './ui.js'
import { buildStats, replaced } from './stats.js'
import { abilityCost, calculate, cooldownHaste, cooldownTiming, maxRank, ratingPercent, remainingArmor, specialEffects } from './scaling.js'
import { abilities, format, attributes, compareSkills, cooldownSource, exportSource, outputs } from './stats-view.js'
import { orderFor } from './skill-order-view.js'

const number = n => format('',n)
const interval = values => values.map(number).join('–')
const link = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)} ↗</a>`
const ref = (db, source) => db.timings.patches?.[source]?.url ?? source
const sourceLink = (db,source) => link(ref(db,source), source.startsWith('http') ? 'Source' : source)
const tag = kind => outputs[kind] ?? 'Cooldown'

export function abilityChanges(db,p,slot,id,current,consumed,layout) {
  if (!p.hero || !db.scaling[p.hero]) return ''
  const rows = compareSkills(db,p,slot,id,current,consumed)
  const deltas = rows.map(row => {
    const time = row.kind === 'cooldown'
    const name = db.abilities[p.hero][row.slot].name
    const showLabel = row.label.startsWith('Per ') || ['heal','buff','shield'].includes(row.kind) ||
      rows.some(r=>r !== row && r.slot === row.slot && r.kind !== 'cooldown')
    const extra = time ? ' cooldown' : showLabel ? ` · ${row.label}` : ''
    const label = keycap(row.slot,layout) + esc(name + extra) + (row.partial ? '*' : '')
    if (row.fromRange) return `<span>${label} <b>${interval(row.fromRange)} → ${interval(row.toRange)}</b></span>`
    const diff = row.to - row.from
    return `<span>${label} <b class="${(time ? diff < 0 : diff > 0) ? 'gain' : 'loss'}">${row.estimated ? '≈' : ''}${format('',diff,true)}${time ? 's' : ''}</b></span>`
  })
  const old = slot === 'crest' ? p.crest : p.items[slot]
  const movement = movementChanges(db,p,replaced(p,slot,id,consumed),old,id)
  if (movement) deltas.push(movement)
  const hasExtras = key => db.modifiers[key]?.some(r => r.scope === 'ability' && (r.minMultiplier || r.flat != null))
  if (hasExtras(id) || hasExtras(old) || p.items.includes('entropy')) {
    const specials = build => specialEffects(build).map(e => e.amount != null
      ? `${e.name} +${number(e.amount)} per eligible hit` : `${e.name} +10–20% ability damage`)
    const before = specials(buildStats(db,p))
    const after = specials(buildStats(db,replaced(p,slot,id,consumed)))
    for (const extra of after) if (!before.includes(extra)) deltas.push(`<span class="gain">${esc(extra)}</span>`)
    for (const extra of before) if (!after.some(s => s.split(' +')[0] === extra.split(' +')[0])) deltas.push(`<span class="loss">Removed ${esc(extra)}</span>`)
  }
  if (!deltas.length) return ''
  return `<span class="skill-changes">${deltas.join('')}${rows.some(r => r.partial) ? '<span>* Known terms only</span>' : ''}</span>`
}

export function gearEffects(db, ids, title = 'Item effects', layout) {
  const effects = ids.filter(id=>db.modifiers[id]?.length)
  if (!effects.length) return ''
  return `<details class="rules"><summary>${esc(title)}</summary>
    ${effects.map(id => `<h3>${esc(db.items.get(id).name)}</h3>
      ${db.modifiers[id].map(e=>`<p>${link(e.url,e.name)} ${abilityText(e.text,layout)}</p>`).join('')}`).join('')}
  </details>`
}

function equation(db, row) {
  const {kind, start, terms, value, partial, label} = row
  const estimated = partial && row.estimateBaseGrowth
  const prefix = estimated ? '≈' : partial ? '+' : ''
  const qualifier = estimated ? 'Estimated base · ' : partial ? 'Known terms only · ' : ''
  const formula = terms.map(t => row.step ? `1 per ${row.step} ${attributes[t.field]}` :
    `${Number(t.rate.toFixed(5))}% ${attributes[t.field]}`)
  if (start != null && (start || !formula.length)) formula.unshift(number(start))
  const expression = formula.join(' + ')
  const computed = row.range ?
    `(${expression}) × ${interval([row.factors[0].minMultiplier,row.factors[0].maxMultiplier])}` :
    row.factor === 1 ? expression : `(${expression}) × ${number(row.factor)}`
  const vs = row.vs ? `<p class="after-armor">After ${number(row.vs.armor)} effective armor · <b>${prefix}${interval((row.range ?? [value]).map(n=>n*row.vs.ratio))}</b></p>` : ''
  return `<div class="equation" data-output="${kind}">
    <div><span>${row.augment ? `${esc(row.augment)} · ` : ''}${esc(label)}${kind === 'buff' ? '' : ` · ${tag(kind)}`}</span>
      <b>${prefix}${row.range ? interval(row.range) : number(value)}</b></div>
    <p>${qualifier}${esc(computed)} ${[row.source,...(row.also ?? [])].map(s=>sourceLink(db,s)).join(" ")}</p>
    ${row.rateScaling ? `<p>${terms[0].baseRate}% plus ${row.rateScaling.points} percentage points per ${row.rateScaling.per} ${attributes[row.rateScaling.field]}.</p>` : ''}
    ${vs}
    ${row.note ? `<p>${esc(row.note)}</p>` : ''}
    ${row.factors.length > 1 ? '<p>Multiple damage boosts equipped. Their combined effect is unverified and excluded.</p>' : ''}
  </div>`
}

function stanceTiming(db,hero,slot,rank,total) {
  const base = db.combat?.[hero]?.[slot]
  if (!base || (hero !== 'wukong' && hero !== 'eden')) return ''
  const other = stanceSource(hero,slot,base,true)
  if (other === base) return ''
  // Match the ability title. Wukong lists Spirit first, Eden lists Ranged.
  const names = hero === 'wukong' ? ['Spirit','Body'] : ['Ranged','Melee']
  const forms = hero === 'wukong' ? [other,base] : [base,other]
  const values = forms.map((s,i) => {
    const start = s.cooldown[rank-1] ?? s.cooldown[0]
    const {value} = cooldownTiming(total,slot,start)
    const cost = s.cost[rank-1] ?? s.cost[0]
    return `<span>${names[i]} · ${start !== value ? `${number(start)} → ` : ''}${number(value)}s${cost ? ` · ${cost} mana` : ''}</span>`
  })
  return `<div class="timing">${values.join('')}${sourceLink(db,'1.14')}${hero==='wukong' && slot==='alternative' ? ` ${sourceLink(db,'1.17')}` : ''}</div>`
}

function costLabel(db,p,slot,rank,build) {
  const patch = db.timings.heroes?.[p.hero]?.[slot]?.cost
  const costs = db.combat?.[p.hero]?.[slot]?.cost
  const listed = patch?.values[rank-1] ?? patch?.values[0]
  const base = costs?.[rank-1] ?? costs?.[0] ?? listed
  if (base == null) return ''
  const {value,rule} = abilityCost(build,slot,base)
  if (!patch && !rule) return ''
  const conflict = listed != null && listed !== base
  const source = conflict ? link(exportSource,'1.19.1 estimate') : patch && sourceLink(db,patch.version)
  return `<span>Cost ${value} ${rule ? link(rule.url,rule.name) : source}</span>${conflict ?
    `<span>Sources differ. Patch ${sourceLink(db,patch.version)} lists ${listed} mana.</span>` : ''}`
}

function skill(db,p,slot,rows,build,layout,ranks) {
  const {total} = build
  const info = db.abilities[p.hero][slot]
  const count = ['basic','passive'].includes(slot) ? 0 : rankLimit(p.hero,slot)
  const rank = Math.min(maxRank(db,p.hero,slot), ranks[slot] ?? 1)
  const unlocked = {...p.ranks}
  delete unlocked[slot]
  const autoRank = p.ranks[slot] == null ? ranks[slot] : fightRanks({...p,ranks:unlocked})[slot]
  const auto = autoRank ? `Auto · ${autoRank}` : 'Auto · –'
  const cost = costLabel(db,p,slot,rank,build)
  const cooldown = rows.find(row=>row.kind === 'cooldown')
  const formulas = rows.filter(row=>row.kind !== 'cooldown')
  const fallback = info.mechanic ? `<p class="unverified">${esc(info.mechanic)} ${sourceLink(db,info.reference)}</p>` :
    '<p class="unverified">No verified scaling formula yet.</p>'
  const select = count > 1 ? `<label class="rank">Rank
    ${choiceButton(`${info.name} rank`,`data-rank="${slot}"`,{...numbers(count),auto},p.ranks[slot] ?? 'auto')}</label>` : ''
  return `<article class="skill" data-ability="${slot}">
    <div class="skill-title">${art(info)}<div><div class="skill-slot"><small>${abilities[slot]}</small>${keycap(slot,layout)}</div><h3>${esc(info.name)}</h3></div>${select}</div>
    ${count && !ranks[slot] ? '<span class="rank-preview">Unlearned · Rank 1 preview</span>' : ''}
    ${startingRank(p.hero,slot) ? '<span class="rank-preview">Free at level 1 · Requires 300 Heat</span>' : ''}
    <p class="reason">${esc(info.hint)}</p>
    ${stanceTiming(db,p.hero,slot,rank,total) || (cooldown || cost ? `<div class="timing">
      ${cooldown ? `<span>Cooldown ${cooldown.start !== cooldown.value ? `${number(cooldown.start)} → ` : ''}${number(cooldown.value)}s ${cooldown.conflict ? link(cooldownSource(cooldown),'1.19.1 estimate') : sourceLink(db,cooldownSource(cooldown))}</span>` : ''}
      ${cost}
      ${slot === 'ultimate' && cooldown ? `<span class="haste-detail"><span>${number(total.abilityHaste ?? 0)} ability haste</span> + <span>${number(total.ultimateHaste ?? 0)} ultimate haste</span> = <b>${number(cooldown.haste)} total</b></span>` : ''}
      ${cooldown?.conflict ? `<span>Sources differ. Patch ${sourceLink(db,cooldown.conflict.version)} lists ${number(cooldown.conflict.listed)}s before haste.</span>` : ''}
    </div>` : '')}
    ${skillTravel(db,p,slot)}
    ${formulas.map(row => equation(db,row)).join('') || fallback}
  </article>`
}

function leveling(db,p,layout) {
  const {source,patch,adjusted,steps,matches,rate,tab} = orderFor(p)
  if (!source) return '<p>Using a generic leveling order.</p>'
  const fallback = p.role && p.role !== source
  const url = `https://pred.gg/heroes/${p.hero}?role=${source.toUpperCase()}`
  const skills = [...new Set(steps)].map(slot => {
    const levels = steps.flatMap((s,i) => s===slot ? [i+1] : [])
    if (startingRank(p.hero,slot)) levels.unshift('1 (free)')
    return `<div>${keycap(slot,layout)}<span>${esc(db.abilities[p.hero][slot].name)}</span><b>${levels.join(' · ')}</b></div>`
  })
  return `<details class="skill-order" data-effect="order">
    <summary>Auto order · ${source}${fallback?' fallback':''}${adjusted?' · Adjusted':''}</summary>
    ${fallback?`<p>No ${esc(p.role)} chart. Only the skill order comes from ${source}.</p>`:''}
    <p>Hero levels for each ability. Manual ranks take priority.</p>
    ${skills.join('')}
    <p>${link(url,`Pred.gg ${patch}`)} · Build ${tab} won ${rate}% of ${matches} ${matches===1?'match':'matches'}. ${matches<50?'Small sample. ':''}Pred.gg gives no win rate for the skill order itself.${adjusted?' We adjusted the chart to fit rank limits.':''}</p>
  </details>`
}

export function kit(db, p, layout) {
  const hero = db.heroes.get(p.hero)
  const build = buildStats(db,p)
  const ranks = fightRanks(p)
  const rows = calculate(db,p,build,ranks)
  return `<section class="panel" id="abilities">
    <div class="row">${title('spark','Abilities')}<a href="#stats">Stats ↑</a></div>
    ${layoutPicker(layout)}${mouseKeys(layout)}
    ${leveling(db,p,layout)}
    <p class="reason">Auto uses the fight ranks at level ${p.level}. Choose a rank to lock it or Auto to clear it. Values are before defenses. A leading + shows only the verified part of a formula.</p>
    ${p.target?`<p class="reason">Armor estimates use ${esc(p.target.hero.name)}’s recorded build. Shields, other damage reductions and negative armor are excluded.</p>`:''}
    ${specialEffects(build).map(r=>`<p class="bonus-event">${esc(r.name)} · ${r.amount == null ? `${esc(r.text)} Active damage shows the full range where applicable. The exact curve is unknown.` :
      `+${number(r.amount)} damage per eligible ability hit, once per target every ${r.intervalSeconds}s.`}</p>`).join('')}
    ${Object.keys(abilities).map(slot => skill(db,p,slot,rows.filter(r=>r.slot === slot),build,layout,ranks)).join('')}
    <div class="source">${link(hero.url,`${hero.name} on Predecessor`)}</div>
  </section>`
}

export function scaleSummary(db,p,layout) {
  const rows = calculate(db,p)
  const fields = Object.keys(attributes).filter(key => rows.some(r => r.terms?.some(t=>t.field===key) || r.rateScaling?.field===key))
  const input = (key,label,max) => `<label>${label}<input type="number" inputmode="numeric" min="1" max="${max}" step="1" data-scenario="${key}" value="${p[key]}"></label>`
  const target = fields.some(field => field.startsWith('target'))
  const self = fields.includes('missingHealth') || p.items.includes('aegis-of-agawar') ||
    p.hero==='greystone' || buildStats(db,p).effects.some(r=>r.aboveHp!=null) || ['aion','idrisil','weald'].includes(p.eternal)
  return `<div class="row profile-actions">
    <a href="#abilities">Ability ranks ↓</a>
    <a href="#bat">BAT ↓</a>
    <a href="#movement">Movement &amp; Blink ↓</a>
    <button class="link" data-do="history">Patch history</button>
  </div>
  ${target || self ? `<div class="scenario">
    ${self ? input('hp','Own health %',100) : ''}
    ${target && !p.target ? input('targetMax','Target max HP',100000) : ''}
    ${fields.includes('targetCurrentHealth') || fields.includes('targetMissingHealth') ? input('targetHp','Target health %',100) : ''}
    <span>${self ? 'Swaps keep your health percentage fixed.' : p.target ? 'Target HP follows the opposing build.' : p.opponents ? 'Custom HP ignores enemy defenses.' : 'Enter a custom value or add an opponent in Draft.'}</span>
  </div>` : ''}
  <details class="rules" id="by-stat"><summary>Scaling by stat</summary>
    <p>These are direct ratios at the selected ranks. Total physical power includes bonus power. Damage multipliers and separate item hits come later.</p>
    <div class="ratios">${fields.map(key=>`<div><h3>${esc(attributes[key])}</h3>
      ${rows.flatMap(row=> (row.terms ?? []).filter(t=>t.field===key).map(t=>`<div>
        <span>${keycap(row.slot,layout)}${esc(db.abilities[p.hero][row.slot].name)} · ${esc(row.label)}</span><b>${row.step ? `1 per ${row.step}` : `${Number(t.rate.toFixed(5))}%`}</b>
      </div>`)).join('')}
      ${rows.filter(r=>r.rateScaling?.field===key).map(r=>`<div>
        <span>${esc(r.label)} · ${esc(attributes[r.terms[0].field])}</span><b>+${r.rateScaling.points} pp per ${r.rateScaling.per}</b>
      </div>`).join('')}</div>`).join('')}</div>
  </details>
  ${gearEffects(db,[p.crest,...p.items],'Equipped item effects',layout)}`
}

export function percentGuide(db,total) {
  const haste = total.abilityHaste ?? 0
  const ultimate = cooldownHaste(total,'ultimate')
  const tenacity = total.tenacity ?? 0
  return `<details class="rules">
    <summary>How percentages work</summary>
    <p>Ability haste applies to all four active abilities. Ultimate haste adds to it only for the ultimate. ${link('https://www.predecessorgame.com/en-US/news/patch-notes/v1-3-patch-notes','Omeda 1.3')}</p>
    <p>Primary, secondary and alternate · ${number(haste)} haste reduces cooldowns by ${number(ratingPercent(haste))}%.</p>
    <p>Ultimate · ${number(ultimate)} total haste reduces its cooldown by ${number(ratingPercent(ultimate))}%. ${link('https://predecessor.wiki.gg/wiki/Ability_Haste','Haste formula')}</p>
    <p>${number(tenacity)} tenacity reduces affected crowd control by ${number(ratingPercent(tenacity))}%. Both ratings use 100 × rating ÷ (100 + rating).</p>
    <p>Percentage armor shred applies to the armor left over. A 30% shred followed by 20% leaves 70% × 80% = ${number(remainingArmor([30,20])*100)}%, for 44% total shred. ${sourceLink(db,'1.14')}</p>
    <p>Previews include listed stats and modeled effects from draft choices. Enter stacks and active effects above. Unknown or unmodeled effects are excluded.</p>
    ${link('https://github.com/nerdalytics/pred-matchup/blob/main/data/targets.md','Target calculations')} · ${link('https://github.com/nerdalytics/pred-matchup/blob/main/data/scaling.md','Formula coverage')}
  </details>`
}
