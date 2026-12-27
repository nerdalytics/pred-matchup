import { timedChoice } from './fight-scope.js'
import { blessingCoverage } from './blessing-catalog.js'
import { art, esc, selected } from './ui.js'
import { choices, progress, controls } from './loadout.js'
import { icon } from './icons.js'
import { killGroups, killNotes } from './kills.js'

function effect(entry, movement = false, hero = '') {
  if (!entry) return ''
  const status = blessingCoverage[entry.id]?.status
  const fixed = hero === 'eden' && entry.id === 'mechadrive'
  const timed = timedChoice(entry.id) && !fixed
  let badge = 'Reference · excluded from estimates'
  if (entry.rules?.length || movement || status === 'stats') badge = 'Build calculation'
  if (status === 'outside') badge = 'Outside combat'
  if (timed) badge = status === 'modeled' ? 'Fight model' : 'Fight model · partial'
  if (fixed) badge = 'Inactive · fixed stance'
  return `<p class="draft-effect"><span>${esc(entry.text)}<br>
    <span class="scope ${timed ? 'timed' : ''}">${badge}</span></span>
    <a href="${esc(entry.url)}" target="_blank" rel="noopener" aria-label="Source for ${esc(entry.name)}">${icon('external', 15)}</a>
  </p>`
}

function optionGroup(label, key, options, active, movement = false, hero = '') {
  return `<div class="draft-group" role="group" aria-label="${label}">
    <small>${label}</small>
    <div class="draft-options">
      ${options
        .map((row) => {
          const picked = row.id === active?.id
          return `<button type="button" data-choice="${key}" value="${esc(row.id)}" ${selected(picked)}
          aria-description="${esc(row.text)}" title="${esc(row.text)}">
          ${esc(row.name)}${picked ? icon('check', 15) : ''}
        </button>`
        })
        .join('')}
    </div>
    ${effect(active, movement, hero)}
  </div>`
}

export function loadout(db, p, seat, expanded = false) {
  if (!p.hero || !db.augments?.[p.hero]) return ''
  const { deity, minors, augment } = choices(db, p)
  const eternal = db.eternals.get(p.eternal)
  const n = progress(db, p)
  const movement =
    db.mobility?.[p.hero]?.some((r) => r.augment === p.augment) ||
    db.movement?.effects?.some((e) => e.when === 'augment' && e.id === p.augment)
  const summary = [eternal?.name, ...minors.map((e) => e?.name), augment?.name].filter(Boolean).join(' · ')
  return `<details class="loadout" data-loadout="${seat}" ${expanded ? 'open' : ''}>
    <summary>
      ${eternal ? art(eternal, 'eternal') : icon('crystal', 22)}
      <span><strong>${esc(db.heroes.get(p.hero).name)} · Draft choices</strong>
        <span class="reason">${esc(summary || 'Choose an Eternal, two blessings and an augment')}</span>
      </span>
      <span class="progress ${n === 4 ? 'gain' : ''}">${n === 4 ? 'Ready' : `${n}/4`}</span>${icon('down', 16)}
    </summary>
    <div class="draft-fields">
      <div class="draft-eternal">
        <button type="button" data-choice="eternal" aria-haspopup="dialog"
          aria-label="${eternal ? `Change Eternal · ${esc(eternal.name)}` : 'Choose Eternal'}">
          ${eternal ? art(eternal, 'eternal') : icon('crystal', 24)}
          <span><small>Eternal</small>${esc(eternal?.name ?? 'Choose')}</span>
          ${icon('arrow', 17)}
        </button>
        ${deity && eternal ? effect({ ...deity, name: eternal.name, id: eternal.id }) : '<p class="draft-effect">Choose an Eternal to see its minor blessings.</p>'}
      </div>
      ${deity ? optionGroup('Minor blessing 1', 'first', deity.minor[0], minors[0], false, p.hero) + optionGroup('Minor blessing 2', 'second', deity.minor[1], minors[1]) : ''}
      ${optionGroup('Hero augment', 'augment', db.augments[p.hero], augment, movement)}
    </div>
    <p class="reason draft-hint">Tap a blessing or augment to see its effect. Tap again to clear it.</p>
  </details>`
}

function killSlider(p, group, { id, name, range, max }) {
  const value = p.conditions[id] ?? 0
  const title = esc(group.id === 'match' ? name : `${group.name} · ${name}`)
  return `<div class="kill-count">
    <label><span>${esc(name)} <output>${value}</output></span>
      <input type="range" min="0" max="${Math.max(range, value)}" step="1" value="${value}" data-kills data-condition="${esc(id)}" aria-label="${title}">
    </label>
    <input type="number" inputmode="numeric" min="0" max="${max}" step="1" value="${value}" data-condition="${esc(id)}" aria-label="Exact count · ${title}">
  </div>`
}

export function killsPanel(db, p) {
  const groups = killGroups(db, p)
  return `<details class="rules kills">
    <summary>Unit kills <b>${p.conditions.unitKills ?? 0}</b></summary>
    <p>Count each unit once. Creep score (CS) can award several points for one kill.</p>
    ${groups
      .map((group) => {
        const period = group.id === 'match' ? '' : group.id === p.crest ? ' · This stage' : ' · While owned'
        const notes = killNotes(db, p, group.id)
        return `<div class="kill-group">
        ${group.id !== 'match' || groups.length > 1 ? `<small>${esc(group.name + period)}</small>` : ''}
        ${group.fields.map((f) => killSlider(p, group, f)).join('')}
        ${notes.map((note) => `<p>${esc(note)}</p>`).join('')}
      </div>`
      })
      .join('')}
    ${groups.length > 1 ? '<p>Enter kills separately for each item or crest stage. Exclude earlier kills and count each kill in only one category per item.</p>' : ''}
    <a target="_blank" rel="noopener" href="https://github.com/nerdalytics/pred-matchup/blob/main/data/kills.md">How kills count ↗</a>
  </details>`
}

export function conditions(db, p) {
  const fields = controls(db, p).filter((field) => !field.kill)
  return `${killsPanel(db, p)}<details class="rules conditions"><summary>Stacks & active effects</summary>
    <p>Enter observed counts and toggle active effects. Use Other bonus HP for extra health the calculator hasn’t counted.</p>
    <div class="scenario">
      ${fields
        .map(({ name, id, max, toggle, initial = 0 }) => {
          const value = p.conditions[id] ?? initial
          const props = toggle
            ? `type="checkbox" ${value ? 'checked' : ''}`
            : `type="number" inputmode="numeric" min="0" max="${max}" step="1" value="${value}"`
          return `<label>${esc(name)}<input ${props} data-condition="${esc(id)}"></label>`
        })
        .join('')}
    </div>
  </details>`
}
