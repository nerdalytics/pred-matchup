import {owner, selectedSeat} from './match.js'
import {stats, abilities, buildStats, format, maxLevel} from './stats.js'
import {esc, art, selected, title, control} from './ui.js'
import {icon} from './icons.js'

export const who = seat => seat === 'trial' ? 'Test build' : seat === 0 ? 'You' :
  seat < 5 ? 'Ally ' + seat : 'Enemy ' + (seat - 4)

export function levelSelect(p) {
  return `<label class="level">Level
    <select aria-label="Hero level" id="level">${Array.from({length:maxLevel}, (_, i) =>
      `<option ${i + 1 === p.level ? 'selected' : ''}>${i + 1}</option>`).join('')}</select>${icon('down',15)}</label>`
}

export function inventory(db, p, showEternal = true) {
  const special = (type, entry) => `<button data-slot="${type}" class="special">
      ${entry ? art(entry, type) : icon(type === 'crest' ? 'crest' : 'crystal', 26)}
      <span><small>${type}</small>${esc(entry?.name || 'Choose')}</span>${icon('down', 15)}
    </button>`
  return `<div class="inventory">
      <div class="specials">${showEternal ? special('eternal', db.eternals.get(p.eternal)) : levelSelect(p)}${special('crest', db.items.get(p.crest))}</div>
      <div class="gear">${p.items.map((id, i) => {
        const item = db.items.get(id)
        const label = 'Item ' + (i + 1) + (item ? ' · ' + item.name : '')
        return `<button data-slot="${i}" title="${esc(label)}" aria-label="${esc(label)}">${item ? art(item) : icon('plus')}</button>`
      }).join('')}</div>
    </div>`
}

export function estimate(db, p) {
  const hero = db.heroes.get(p.hero)
  return `<span class="estimate">${hero ? esc(hero.name) + ' · Level ' + p.level : 'Equipment only'} · Before caps and passive effects</span>`
}

const signed = (key, value) => `<b class="${value > 0 ? 'gain' : 'loss'}">${format(key, value, true)}</b>`

export function changes(rows) {
  if (!rows.length) return '<span class="estimate">No change to listed stats</span>'
  return `<span class="changes">${rows.map(({key, from, to}) =>
    `<span class="change"><span>${stats[key]}</span><span>${format(key, from)} → <strong>${format(key, to)}</strong></span>${signed(key, to - from)}</span>`
  ).join('')}</span>`
}

export function recentChanges(recent) {
  return recent ? `<div class="recent" role="status"><small>${esc(recent.label)}</small>${changes(recent.rows)}</div>` : ''
}

function statTable(db, p, recent) {
  const {base, total} = buildStats(db, p)
  const rows = Object.entries(stats).filter(([key]) => key in total)
  return `<section class="panel" id="stats">
    <div class="row">${title('In game','Hero stats')}<a href="#abilities">Abilities ↓</a></div>
    <p class="reason">Level ${p.level} estimates include fixed gear bonuses. Caps, passives, stacks, Eternals and temporary effects are excluded.</p>
    <table aria-label="Hero stats at level ${p.level}"><thead><tr>
      <th scope="col">Stat</th><th scope="col">Base</th><th scope="col">Gear</th><th scope="col">Total</th>
    </tr></thead><tbody>
    ${rows.map(([key,label]) => {
      const start = base[key] ?? 0
      const bonus = total[key] - start
      const changed = recent?.rows.some(row => row.key === key)
      return `<tr data-stat="${key}" class="${changed ? 'changed' : ''}"><th scope="row">${label}</th>
        <td>${format(key, start)}</td><td>${bonus ? signed(key, bonus) : '–'}</td>
        <td>${format(key, total[key])}</td></tr>`
    }).join('')}</tbody></table>
  </section>`
}

function kit(db, hero) {
  const skills = db.abilities[hero.id]
  return `<section class="panel" id="abilities">
    <div class="row">${title('spark','Abilities')}<a href="#stats">Stats ↑</a></div>
    ${Object.entries(abilities).map(([key,label]) => {
      const skill = skills[key]
      return `<div class="skill" data-ability="${key}">${art(skill)}
        <div><small>${label}</small><h3>${esc(skill.name)}</h3>
        ${skill.hint ? `<p class="reason">${esc(skill.hint)}</p>` : ''}</div>
      </div>`
    }).join('')}
    <a class="source" href="${esc(hero.url)}" rel="noopener" target="_blank">${esc(hero.name)} on Predecessor ${icon('external',15)}</a>
  </section>`
}

export function profile(db, m, recent) {
  const seat = selectedSeat(m)
  const p = owner(m, seat)
  const hero = db.heroes.get(p.hero)
  const trial = seat === 'trial'
  const members = m.players.map((member, n) => member.hero ?
    `<button data-member="${n}" ${selected(n === seat)}>${art(db.heroes.get(member.hero))}${who(n)}</button>` : '').join('')
  return `<section class="profile panel">
    ${members ? `<div class="members chips" role="group" aria-label="Choose a build">
      <button data-member="trial" ${selected(trial)}>Test build</button>${members}</div>` : ''}
    <div class="row portrait">
      ${art(hero)}<div><small>${hero.roles.join(' · ')}</small><h2>${esc(hero.name)}</h2></div>
      ${control('Browse heroes', 'browse')}
    </div>
    <div class="row context"><p class="reason">${trial ? 'Test build · Separate from your match' :
      'Editing the match build for ' + (seat === 0 ? 'your hero' : who(seat)) + '.'}</p>
      ${trial && (p.crest || p.items.some(Boolean)) ? '<button data-do="clearTrial" class="link">Clear items</button>' : ''}</div>
    ${inventory(db, p, false)}
    ${recentChanges(recent)}
  </section>
  <div class="profile-grid">${statTable(db, p, recent)}${kit(db, hero)}</div>`
}
