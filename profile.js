import {slotAttributes} from './item-order.js'
import {buildTools} from './build-view.js'
import {choiceButton,numbers} from './choices.js'
import {attackTiming,movementPanel} from './movement.js'
import {against,targetPanel} from './targets-view.js'
import {loadout,conditions} from './loadout-view.js'
import {selectedSeat} from './match.js'
import { buildStats, maxLevel } from './stats.js'
import {kit, scaleSummary, percentGuide} from './ability-view.js'
import {esc, art, selected, title, control, stackDescription} from './ui.js'
import {icon} from './icons.js'
import { stats, format } from './stats-view.js'

export const who = seat => seat === 'trial' ? 'Test build' : seat === 0 ? 'You' :
  seat < 5 ? `Ally ${seat}` : `Enemy ${seat - 4}`

export function levelSelect(p) {
  return `<label class="level">Level
    ${choiceButton('Hero level','id="level"',numbers(maxLevel),p.level)}</label>`
}

export function inventory(db, p, showEternal = true) {
  const special = (type, entry) => `<button data-slot="${type}" class="special"${p.planned?.[type]?' data-planned':''}${stackDescription(entry?.id, p.planned?.[type] && 'Proposed')}>
      ${entry ? art(entry, type) : icon(type === 'crest' ? 'crest' : 'crystal', 26)}
      <span><small>${type}</small>${esc(entry?.name || 'Choose')}</span>${icon('down', 15)}
    </button>`
  return `<div class="inventory">
      <div class="specials">${showEternal ? special('eternal', db.eternals.get(p.eternal)) : levelSelect(p)}${special('crest', db.items.get(p.crest))}</div>
      <div class="gear">${p.items.map((id, i) => {
        const item = db.items.get(id)
        const label = `Item ${i + 1}${item ? ` · ${item.name}` : ''}`
        return `<button data-slot="${i}" ${slotAttributes(p,i)} title="${esc(label)}" aria-label="${esc(label)}">${item ? art(item) : icon('plus')}</button>`
      }).join('')}</div>
    </div>`
}

export function estimate(db, p) {
  const hero = db.heroes.get(p.hero)
  return `<span class="estimate">${hero ? `${esc(hero.name)} · Level ${p.level}` : 'Equipment only'} · Raw estimates · * Partial scaling</span>`
}

const signed = (key, value) => `<b class="${value > 0 ? 'gain' : 'loss'}">${format(key, value, true)}</b>`

export function changes(rows) {
  if (!rows.length) return '<span class="estimate">No change to listed stats</span>'
  return `<span class="changes">${rows.map(({key, from, to}) =>
    `<span class="change"><span>${stats[key]}</span><span>${format(key, from)} → <strong>${format(key, to)}</strong></span>${signed(key, to - from)}</span>`
  ).join('')}</span>`
}

export function recentChanges(recent) {
  return recent ? `<div class="recent" role="status"><small>${esc(recent.label)}</small>${changes(recent.rows)}${recent.skills ?? ''}</div>` : ''
}

function statTable(db, p, recent) {
  const {base, total: values} = buildStats(db, p)
  const total = {abilityHaste:0, ultimateHaste:0, ...values}
  const rows = Object.entries(stats).filter(([key]) => key in total)
  return `<section class="panel" id="stats">
    <div class="row">${title('In game','Hero stats')}<a href="#abilities">Abilities ↓</a></div>
    <p class="reason">Level ${p.level} estimates include gear and modeled effects from draft choices. Set stacks above for conditional bonuses.</p>
    ${attackTiming(db,p,total)}
    <table aria-label="Hero stats at level ${p.level}"><thead><tr>
      <th scope="col">Stat</th><th scope="col">Base</th><th scope="col">Bonus</th><th scope="col">Total</th>
    </tr></thead><tbody>
    ${rows.map(([key,label]) => {
      const start = base[key] ?? 0
      const bonus = total[key] - start
      const changed = recent?.rows.some(row => row.key === key)
      return `<tr data-stat="${key}" class="${changed ? 'changed' : ''}"><th scope="row">${label}</th>
        <td>${format(key, start)}</td><td>${bonus ? signed(key, bonus) : '–'}</td>
        <td>${format(key, total[key])}</td></tr>`
    }).join('')}</tbody></table>
    ${percentGuide(db,total)}
  </section>`
}

export function profile(db, m, recent, advice='') {
  const seat = selectedSeat(m)
  const p = against(db,m,seat)
  const hero = db.heroes.get(p.hero)
  const trial = seat === 'trial'
  const clear = trial && (p.crest || p.items.some(Boolean)) ? '<button data-do="clearTrial" class="link">Clear items</button>' : ''
  const members = m.players.map((member, n) => member.hero ?
    `<button data-member="${n}" ${selected(n === seat)}>${art(db.heroes.get(member.hero))}${who(n)}</button>` : '').join('')
  return `<section class="profile panel">
    ${members ? `<div class="members chips" role="group" aria-label="Choose a build">
      <button data-member="trial" ${selected(trial)}>Test build</button>${members}</div>` : ''}
    <div class="row hero-heading">
      <div class="hero-identity">
        <div class="row portrait">
          ${art(hero)}<div><small>${hero.roles.join(' · ')}</small><h2>${esc(hero.name)}</h2></div>
          ${control('Browse heroes', 'browse')}
        </div>
        <div class="context"><p class="reason">${trial ? 'Test build · Separate from your match' :
          `Editing the match build for ${seat === 0 ? 'your hero' : who(seat)}.`}</p></div>
      </div>
      ${buildTools(db,p,clear)}
    </div>
    ${inventory(db, p, false)}
    ${recentChanges(recent)}
    ${loadout(db,p,seat,false,false,m.layout)}
    ${advice?`<details class="profile-advice" data-effect="advice"><summary>Item suggestions</summary>${advice}</details>`:''}
    ${targetPanel(db,p)}
    ${scaleSummary(db,p,m.layout)}
    ${conditions(db,p)}
  </section>
  <div class="profile-grid"><div class="attributes">${statTable(db, p, recent)}${movementPanel(db,p,m.layout)}</div>${kit(db, p, m.layout)}</div>`
}
