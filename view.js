import {modes, roles, teamName, blocked, conflicts, searchText} from './match.js'
import {suggestHeroes, suggestItems} from './advice.js'
import {icon} from './icons.js'

const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const selected = yes => `aria-pressed="${yes}"`
const roleButton = (role, current) => `<button data-role="${role}" ${selected(role === current)}>${icon(role, 26)}<span>${role}</span></button>`
const title = (mark, label) => `<h2>${icon(mark, 23)}${esc(label)}</h2>`
const control = (label, action) => `<button class="link" data-do="${action}">${label}${icon('arrow', 15)}</button>`

// Keep text usable when the browser is offline or a third-party image is missing.
export function art(row, css = '') {
  const initials = row.name.split(' ').map(part => part[0]).slice(0, 2).join('')
  return `<span class="art ${css}" aria-hidden="true"><b>${esc(initials)}</b><img loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="" src="${esc(row.image)}"></span>`
}

function toolbar(m) {
  return `<div class="toolbar">
    <nav aria-label="Match phase">${['Draft', 'In game'].map(v =>
      `<button data-view="${v}" ${selected(m.view === v)}>${icon(v, 21)}${v}</button>`).join('')}</nav>
    <label class="mode">${icon('cup', 17)}
      <select aria-label="Game mode" id="mode">${modes.map(mode =>
        `<option ${mode === m.mode ? 'selected' : ''}>${mode}</option>`).join('')}</select>${icon('down', 16)}
    </label>
  </div>`
}

function team(db, m, side) {
  const game = m.view === 'In game'
  const start = side * 5
  const players = m.players.slice(start, start + 5)
  const bans = m.bans.slice(side * 2, side * 2 + 2).map((id, i) => {
    const row = db.heroes.get(id)
    const label = `${teamName[side]} ban ${i + 1}${row ? ' · ' + row.name : ''}`
    return `<button data-ban="${side * 2 + i}" class="ban" title="${esc(label)}" aria-label="${esc(label)}">
      ${row ? art(row) : icon('ban', 18)}</button>`
  }).join('')
  const picks = players.map((p, i) => {
    const n = start + i
    const hero = db.heroes.get(p.hero)
    const who = n === 0 ? 'You' : (side ? 'Enemy ' : 'Ally ') + (side ? i + 1 : i)
    const count = p.items.filter(Boolean).length
    const label = [who, hero?.name, game ? count + (count === 1 ? ' item' : ' items') : ''].filter(Boolean).join(' · ')
    return `<button class="slot ${hero ? 'picked' : ''} ${!n ? 'mine' : ''}" data-seat="${n}" aria-label="${esc(label)}"
      ${game ? selected(n === m.active) : ''}>
      ${hero ? art(hero) : icon('plus', 25)}
      ${hero || !n || game ? `<span class="seat-name">${esc(hero?.name || who)}</span>` : ''}
      ${game ? `<span class="dots" aria-hidden="true">${p.items.map(x => `<i class="${x ? 'yes' : ''}"></i>`).join('')}</span>` : ''}
    </button>`
  }).join('')
  return `<section class="team ${side ? 'enemy' : 'allies'}">
    <div class="row"><h2>${icon(side ? 'enemy' : 'allies', 21)}${teamName[side]}</h2>
      <span class="count">${players.filter(p => p.hero).length}/5</span>
      ${!game && m.mode === 'Ranked' ? `<div class="bans"><small>Bans</small>${bans}</div>` : ''}
    </div>
    <div class="slots">${picks}</div>
  </section>`
}

function heroPicks(db, m) {
  const picks = suggestHeroes(db, m).slice(0, 5)
  return `<section class="suggest">
    <div class="row">${title('spark', 'Suggested picks')}${control('All heroes', 'heroes')}</div>
    <div class="picks">${picks.map(({entry, reason}) => `
      <button class="hero-card" data-pick="${entry.id}" aria-label="Pick ${esc(entry.name)}" aria-description="${esc(reason)}">
        <span class="cover">${art(entry)}<span class="hero-name">${esc(entry.name)}${icon('plus', 18)}</span></span>
        <span class="reason">${esc(reason)}</span>
      </button>`).join('')}
    </div>
    ${!picks.length ? '<p>No eligible picks for this role. Browse all heroes or change your role.</p>' : ''}
  </section>`
}

function equipment(db, m) {
  const n = m.active
  const p = m.players[n]
  const hero = db.heroes.get(p.hero)
  const who = n === 0 ? 'You' : n < 5 ? 'Ally ' + n : 'Enemy ' + (n - 4)
  const special = (type, entry) => `<button data-slot="${type}" class="special">
      ${entry ? art(entry, type) : icon(type === 'crest' ? 'crest' : 'crystal', 26)}
      <span><small>${type}</small>${esc(entry?.name || 'Choose')}</span>${icon('down', 15)}
    </button>`
  return `<section class="equipment ${n < 5 ? 'allies' : 'enemy'}">
    <div class="row">
      <h2>${esc(hero ? hero.name + ' · ' + who : who)}</h2>
      ${control(hero ? 'Change hero' : 'Add hero', 'editHero')}
    </div>
    <div class="inventory">
      <div class="specials">${special('eternal', db.eternals.get(p.eternal))}${special('crest', db.items.get(p.crest))}</div>
      <div class="gear">${p.items.map((id, i) => {
        const item = db.items.get(id)
        const label = 'Item ' + (i + 1) + (item ? ' · ' + item.name : '')
        return `<button data-slot="${i}" title="${esc(label)}" aria-label="${esc(label)}">${item ? art(item) : icon('plus')}</button>`
      }).join('')}</div>
    </div>
  </section>`
}

function itemPicks(db, m) {
  const name = db.heroes.get(m.players[0].hero)?.name
  const picks = suggestItems(db, m).slice(0, 6)
  const full = m.players[0].items.every(Boolean)
  const heading = name ? 'Items for ' + name : m.role + ' items'
  return `<section class="suggest">
    <div class="row">${title('shop', heading)}
    ${m.view === 'Draft' ? control(name ? 'Change hero' : 'Pick hero', 'heroes') : control('Your build', 'mine')}</div>
    ${full ? '<p class="note">Your build is full. Select an item to compare replacements.</p>' : ''}
    <div class="items">${picks.map(({entry, reason, kind}) => `
      <button class="item-card" data-details="${entry.id}">
        ${art(entry)}
        <span class="item-text"><span class="item-meta"><small class="${kind}">${kind}</small><span class="cost">${icon('coin', 14)}${entry.cost}</span></span>
        <strong>${esc(entry.name)}</strong><span class="reason">${esc(reason)}</span></span>
      </button>`).join('')}
    </div>
  </section>`
}

export function render(db, m) {
  const draft = m.view === 'Draft'
  const mine = db.heroes.get(m.players[0].hero)
  return toolbar(m) +
    (draft ? `<section class="roles" aria-label="Your role"><h2>Your role</h2>
      <div class="role-options">${roles.map(role => roleButton(role, m.role)).join('')}</div></section>` : '') +
    `<div class="teams ${draft ? '' : 'game'}">${team(db, m, 0)}<span class="vs" aria-hidden="true">VS</span>${team(db, m, 1)}</div>` +
    (draft ? '' : equipment(db, m)) +
    (draft && !mine ? heroPicks(db, m) : '') +
    (!draft || mine || m.players.some(p => p.hero || p.crest || p.eternal || p.items.some(Boolean)) ? itemPicks(db, m) : '')
}

export function dialogHead(text) {
  return `<div class="row dialog-head"><h2 id="dialog-title">${esc(text)}</h2>
    <button class="quiet" data-do="close" aria-label="Close">${icon('close')}</button></div>`
}

export function picker(db, m, target) {
  const {type, seat, slot} = target
  const p = m.players[seat]
  const hero = db.heroes.get(p.hero)
  const isHero = type === 'hero' || type === 'ban'
  const fields = {
    ban: [teamName[Math.floor(seat / 2)] + ' · Ban ' + (seat % 2 + 1), db.heroes.get(m.bans[seat])],
    hero: [seat === 0 ? 'Your hero' : (seat < 5 ? 'Ally ' + seat : 'Enemy ' + (seat - 4)), hero],
    eternal: ['Eternal', db.eternals.get(p.eternal)],
    crest: ['Crest', db.items.get(p.crest)],
    item: ['Item ' + (slot + 1), db.items.get(p.items[slot])]
  }
  const [label, current] = fields[type]
  const prefix = isHero ? '' : (hero?.name || (seat === 0 ? 'You' : seat < 5 ? 'Ally ' + seat : 'Enemy ' + (seat - 4))) + ' · '
  const menu = isHero ? ['All', ...roles] : type === 'item' ? ['All', 'Complete', 'Components', 'Evolved'] : []
  const placeholder = isHero ? 'Search heroes' : type === 'eternal' ? 'Search Eternals' : type === 'crest' ? 'Search crests' : 'Search items or effects'
  return dialogHead(prefix + label) +
    (current ? `<div class="current">${art(current, type)}<span><strong>${esc(current.name)}</strong>
      <span class="reason">${esc(current.hint)}</span></span>
      <button class="remove" data-value="">Remove</button></div>` : '') +
    `<div class="filters"><label class="search">${icon('search')}<input type="search" autocapitalize="off" autocomplete="off" spellcheck="false"
      aria-label="${placeholder}" placeholder="${placeholder}" id="query"></label>
    ${menu.length ? `<div class="chips">${menu.map(f => `<button data-filter="${f}" ${selected(f === 'All')}>${f}</button>`).join('')}</div>` : ''}
    </div><div id="options" class="${isHero ? 'tiles' : 'list'}"></div>`
}

export function results(db, m, target, query, filter) {
  const {type, seat, slot} = target
  const hero = type === 'hero' || type === 'ban'
  const entries = hero ? db.heroes : type === 'eternal' ? db.eternals : db.items
  const terms = query.toLowerCase().split(/\s+/).map(searchText).filter(Boolean)
  const rows = []
  for (const entry of entries.values()) {
    if (type === 'item' && entry.tier === 'crest') continue
    if (type === 'crest' && entry.tier !== 'crest') continue
    if (filter !== 'All') {
      if (hero && !entry.roles.includes(filter)) continue
      if (filter === 'Complete' && (entry.tier !== 'complete' || entry.evolvesFrom)) continue
      if (filter === 'Components' && !['component', 'starter'].includes(entry.tier)) continue
      if (filter === 'Evolved' && !entry.evolvesFrom) continue
    }
    const name = searchText(entry.name)
    const searchable = hero ? name : name + ' ' + searchText([entry.hint, ...entry.tags].join(' '))
    if (!terms.every(s => searchable.includes(s))) continue
    const unavailable = hero ? blocked(m, entry.id, seat, type === 'ban') :
      type === 'item' && conflicts(db, m.players[seat], entry, slot) ? 'Already equipped or conflicts' : ''
    const attrs = `data-value="${entry.id}" ${unavailable ? 'disabled' : ''}`
    const content = hero ?
      `<button ${attrs}>${art(entry)}<strong>${esc(entry.name)}</strong>${unavailable ? `<small>${unavailable}</small>` : ''}</button>` :
      `<button ${attrs}>${art(entry, type)}<span><strong>${esc(entry.name)}</strong><span class="reason">${esc(unavailable || entry.hint)}</span></span>
        ${entry.cost ? `<span class="cost">${icon('coin', 14)}${entry.cost}</span>` : ''}</button>`
    rows.push({content, score: (unavailable ? 4 : 0) + (terms.length && !name.includes(terms.join('')) ? 2 : 0)})
  }
  return rows.sort((a,b) => a.score - b.score).map(row => row.content).join('') || '<p>No matches. Try another name or filter.</p>'
}

export function details(db, m, id) {
  const {entry, reason, kind} = suggestItems(db, m).find(r => r.entry.id === id)
  const p = m.players[0]
  const free = p.items.indexOf('')
  const action = free >= 0 ? `<button class="primary" data-buy="${free}">${icon('plus')}Add to your build</button>` :
    `<p>Replace one of your items</p><div class="list">${p.items.map((old, i) =>
      `<button data-buy="${i}">${art(db.items.get(old))}${esc(db.items.get(old).name)}</button>`).join('')}</div>`
  return dialogHead(entry.name) + `<div class="info"><div class="current">${art(entry)}<span><span class="cost">${icon('coin', 16)}${entry.cost} gold</span>
    <p>${esc(entry.hint)}</p></span></div>
    ${kind === 'Core' ? '' : `<p><b>${kind}</b> · ${esc(reason)}</p>`}${action}</div>`
}

