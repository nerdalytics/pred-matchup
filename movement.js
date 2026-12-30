import {fightRanks} from './skill-order.js'
import {keycap} from './controls.js'
import {esc,title} from './ui.js'
import { abilities, format } from './stats-view.js'

const ref = (url,label) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)} ↗</a>`
const guide = file => `https://github.com/nerdalytics/pred-matchup/blob/main/data/${file}.md`

export function attackTiming(db,p,total) {
  const timer = total.basicAttackTime
  const record = db.bat?.heroes?.[p.hero]
  if (!timer || !record) return ''
  const fixed = ['legion','eden','revenant'].includes(p.hero)
  const rate = total.attackRate
  const unit = ['legion','eden'].includes(p.hero) ? 'rounds' : 'attacks'
  const note = p.hero==='eden' && p.conditions.melee ? 'Melee uses a separate chain. The ranged rate does not apply.' :
    p.hero==='legion' && p.augment==='heavy-caliber' ? 'Heavy Caliber changes the timer to 0.75s per round. Reloads interrupt fire.' :
    record.note
  return `<div class="attack-timing" id="bat">
    <strong>${ref(record.source,'BAT')} · Basic Attack Timer</strong>
    <p>${fixed ? 'This hero has a special attack pattern.' :
      'At 100% attack speed, a lower timer means faster attacks.'}</p>
    ${rate ? `<p>${fixed?'':`${format('attackSpeed',total.attackSpeed)} speed · `}<b>${format('attackRate',rate)} ${unit}/s</b> · ${format('basicAttackTime',1/rate)} apart</p>` : ''}
    ${note ? `<p>${esc(note)}</p>` : ''}
    ${ref(guide('bat'),'Timing and limits')}
  </div>`
}

function equipped(p,e) {
  if (e.heroes && !e.heroes.includes(p.hero)) return false
  if (e.when==='item') return p.items.includes(e.id)
  if (e.when==='minor') return p.minors.includes(e.id)
  return p[e.when]===e.id
}

// Apply the hero-specific rows and then the equipped replacements. In
// particular, Tele-Blink replaces the ordinary spell, including its range.
export function movementStats(db,p) {
  const data = db.movement
  const rows = new Map()
  if (!data?.blink || !p.hero) return rows
  const add = row => rows.set(row.label,row)
  data.blink.forEach(add)
  add({label:'Jump height',value:'Unverified',unit:'',source:guide('movement'),
    note:'The notes give launch velocity and gravity without an absolute jump height.'})
  data.common.forEach(add)
  data.heroes[p.hero]?.forEach(add)
  for (const effect of data.effects) {
    if (equipped(p,effect)) effect.rows.forEach(add)
  }
  return rows
}

function display(row) {
  return String(row.value) + (row.unit && !['%','s','×'].includes(row.unit) ? ' ' : '') + row.unit
}

export function movementChanges(db,p,next,old,id) {
  if (!p.hero || !db.movement?.effects?.some(e=>[old,id].includes(e.id))) return ''
  const before=movementStats(db,p)
  const after=movementStats(db,next)
  const changes=[]
  for (const label of new Set([...before.keys(),...after.keys()])) {
    const start=before.has(label) ? display(before.get(label)) : '–'
    const end=after.has(label) ? display(after.get(label)) : '–'
    if (start!==end) changes.push(`<span>${esc(label)} <b>${esc(start)} → ${esc(end)}</b></span>`)
  }
  return changes.join('')
}

export function travelRows(db,p) {
  const ranks = fightRanks(p)
  return (db.mobility?.[p.hero] ?? []).filter(r=>!r.augment || r.augment===p.augment).map(row=>{
    if (row.stack && (p.conditions[row.stack] ?? 0)<row.minStacks) {
      return {...row,value:'Locked',unit:'',note:`+${display(row)} at ${row.minStacks} ${row.stackLabel}. ${row.note}`}
    }
    const values=String(row.value).split('/')
    if (!row.slot || values.length<2 || !values.every(v=>/^\d+(\.\d+)?$/.test(v))) return row
    const rank = Math.min(values.length,ranks[row.slot] ?? 1)
    return {...row,value:Number(values[rank-1]),note:`Rank ${rank} · ${row.value} ${row.unit}. ${row.note??''}`}
  })
}

function metric(row,context='',binding='') {
  return `<div class="metric" data-movement="${esc(row.label)}">
    <div>${binding}${context?`<span>${esc(context)}</span>`:''}${ref(row.source,row.label)}</div>
    <b>${esc(display(row))}</b>
    ${row.note ? `<p>${esc(row.note)}</p>`:''}
  </div>`
}

export function skillTravel(db,p,slot) {
  return travelRows(db,p).filter(r=>r.slot===slot).map(r=>metric(r)).join('')
}

export function movementPanel(db,p,layout) {
  const global = [...movementStats(db,p).values()]
  if (!global.length) return ''
  const travel=travelRows(db,p)
  const blink=r=>/^(Tele-)?Blink/.test(r.label)
  return `<section class="panel movement" id="movement">
    <div class="row">${title('spark','Movement & Blink')}<a href="#stats">Stats ↑</a></div>
    <p class="reason">Distances use game units. Tap a label for its source.</p>
    <div class="metrics">${global.filter(blink).map((r,i)=>metric(r,'',i===0?keycap('blink',layout):'')).join('')}</div>
    ${travel.length ? `<h3>Hero abilities</h3>
      ${travel.map(r=>metric(r,r.slot ? `${abilities[r.slot]} · ${db.abilities[p.hero][r.slot].name}` : '',keycap(r.slot,layout))).join('')}` : ''}
    <h3>Jumping and movement</h3>
    ${global.filter(r=>!blink(r)).map(r=>metric(r)).join('')}
    <div class="source">${ref(guide('movement'),'Movement rules')} · ${ref(guide('mobility'),'Ability distances')}</div>
  </section>`
}
