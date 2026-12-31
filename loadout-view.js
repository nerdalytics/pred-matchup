import { stackSources, campLeaders } from './stacking.js'
import { abilityText } from './controls.js'
import { choiceCoverage, coverageLabels, questionLinks } from './coverage-view.js'
import { art, esc, selected } from './ui.js'
import { choiceButton } from './choices.js'
import { choices, progress, controls } from './loadout.js'
import { conditionLabel, stanceOptions } from './conditions-view.js'
import { icon } from './icons.js'
import { killGroups, killNotes } from './kills-view.js'

function effect(entry, type, hero, layout) {
  if (!entry) return ''
  const {status,note} = choiceCoverage(type,entry,hero)
  const timed = status === 'modeled' || status === 'partial'
  return `<div class="draft-effect"><div>${abilityText(entry.text,layout)}
    <details class="effect-note" data-effect="${esc(entry.id)}">
      <summary><span class="scope ${timed ? 'timed' : ''}">${status === 'partial' ? 'Fight model · partial' : coverageLabels[status]}</span></summary>
      <p>${esc(note)}${questionLinks(type,entry.id)}</p>
    </details></div>
    <a href="${esc(entry.url)}" target="_blank" rel="noopener" aria-label="Source for ${esc(entry.name)}">${icon('external', 15)}</a>
  </div>`
}

function optionGroup(label, key, options, active, {hero, planned}, layout) {
  const kind = key === 'augment' ? 'augment' : 'minor'
  return `<div class="draft-group" role="group" aria-label="${label}">
    <small>${label}</small>
    <div class="draft-options">
      ${options
        .map((row) => {
          const picked = row.id === active?.id
          return `<button type="button" data-choice="${key}" value="${esc(row.id)}" ${selected(picked)}
          ${picked && planned?.[key]?'data-planned':''} aria-description="${picked && planned?.[key]?'Proposed. ':''}${esc(row.text)}" title="${esc(row.text)}">
          ${art(row, kind)}<span class="draft-name">${esc(row.name)}</span>${picked ? icon('check', 15) : ''}
        </button>`
        })
        .join('')}
    </div>
    ${effect(active, kind, hero, layout)}
  </div>`
}

function combatStance(p) {
  const stance = stanceOptions[p.hero]
  if (!stance) return ''
  return `<div class="role-control"><span>Combat stance</span>
    ${choiceButton('Combat stance', `data-stance data-condition="${stance.id}"`, stance.options, p.conditions[stance.id] ?? 'auto')}
  </div>`
}

export function loadout(db, p, seat, expanded = false, inGame = false, layout) {
  if (!p.hero || !db.augments?.[p.hero]) return ''
  const { deity, minors, augment } = choices(db, p)
  const eternal = db.eternals.get(p.eternal)
  const n = progress(db, p)
  const picks = [[eternal, 'eternal'], ...minors.map(entry => [entry, 'minor']), [augment, 'augment']].filter(([entry]) => entry)
  const summary = esc(picks.map(([entry]) => entry.name).join(' · '))
  return `${combatStance(p)}<details class="loadout" data-loadout="${seat}" ${expanded ? 'open' : ''}>
    <summary>
      ${summary ? `<span class="draft-picks" role="img" aria-label="${summary}" title="${summary}">
        ${picks.map(([entry, kind]) => art(entry, kind)).join('')}
      </span>` : icon('crystal', 22)}
      <span><strong>${inGame?'':`${esc(db.heroes.get(p.hero).name)} · `}Draft choices</strong>
        <span class="reason" ${summary ? 'aria-hidden="true"' : ''}>${summary || 'Choose an Eternal, two blessings and an augment'}</span>
      </span>
      <span class="progress ${n === 4 ? 'gain' : ''}">${n === 4 ? 'Ready' : `${n}/4`}</span>${icon('down', 16)}
    </summary>
    <div class="draft-fields">
      <div class="draft-eternal">
        ${inGame?'':`<button type="button" data-choice="eternal" aria-haspopup="dialog" ${p.planned?.eternal?'data-planned':''}
          aria-label="${eternal ? `Change Eternal · ${esc(eternal.name)}` : 'Choose Eternal'}">
          ${eternal ? art(eternal, 'eternal') : icon('crystal', 24)}
          <span><small>Eternal</small>${esc(eternal?.name ?? 'Choose')}</span>
          ${icon('arrow', 17)}
        </button>`}
        ${deity && eternal ? effect({ ...deity, name: eternal.name, id: eternal.id }, 'eternal', p.hero, layout) : '<p class="draft-effect">Choose an Eternal to see its minor blessings.</p>'}
      </div>
      ${deity ? optionGroup('Minor blessing 1', 'first', deity.minor[0], minors[0], p, layout) + optionGroup('Minor blessing 2', 'second', deity.minor[1], minors[1], p, layout) : ''}
      ${optionGroup('Hero augment', 'augment', db.augments[p.hero], augment, p, layout)}
    </div>
    <p class="reason draft-hint">Tap a label to see what the fight uses. Tap a selected blessing or augment again to clear it.</p>
  </details>`
}

function killSlider(p, group, { id, name, range, max }) {
  const value = p.conditions[id] ?? 0
  const title = esc(group.id === 'match' ? name : `${group.name} · ${name}`)
  return `<div class="kill-count">
    <label><span>${esc(name)} <output>${value}</output></span>
      <input type="range" min="0" max="${Math.max(range, value)}" step="1" value="${value}" data-kills data-condition="${esc(id)}" aria-label="${title}">
    </label>
    <input type="number" inputmode="numeric" min="0" max="${max}" step="1" placeholder="–" value="${p.conditions[id] ?? ''}" data-condition="${esc(id)}" aria-label="Exact count · ${title}">
  </div>`
}

function stackingPanel(db,p) {
  const rows=stackSources(db,p)
  if(!rows.length) return ''
  return `<details class="rules stacking">
    <summary>Stacking opportunities · ${rows.length}</summary>
    ${rows.map(({entry,kind,note})=>`<h3>${art(entry,kind)}${esc(entry.name)}</h3><p>${esc(note)}</p>`).join('')}
    ${p.items.includes('manta-scythe') ? `<p>${esc(campLeaders)}</p>` : ''}
    <button class="link" data-do="stacks">Browse stacking icons ${icon('arrow',15)}</button>
  </details>`
}

export function killsPanel(db, p) {
  const groups = killGroups(db, p)
  return `${stackingPanel(db,p)}<details class="rules kills">
    <summary>Unit kills <b>${p.conditions.unitKills ?? 0}</b></summary>
    <p>Count each unit once. Creep score (CS) can award several points for one kill. Leave counts blank for estimates in Find best build. Enter 0 to record none.</p>
    ${groups
      .map((group) => {
        const period = group.id === 'match' ? '' : group.id === p.crest ? ' · This stage' : ' · While owned'
        const source = db.items.get(group.id)
        const notes = killNotes(db, p, group.id)
        return `<div class="kill-group">
        ${source || groups.length > 1 ? `<small>${source ? art(source,group.id === p.crest ? 'crest' : 'item') : ''}${esc(group.name + period)}</small>` : ''}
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
  const fields = controls(db, p).filter((field) => !field.kill && !field.stance)
  return `${killsPanel(db, p)}<details class="rules conditions"><summary>Stacks & active effects</summary>
    <p>Enter observed counts and toggle active effects. Find best build estimates missing progress. Enter 0 to record none or clear a count to allow estimates. Use Other bonus HP for extra health the calculator hasn’t counted.</p>
    ${fields.some((f) => !f.toggle && f.initial) ? '<p>Leave starting charges blank to arrive fully charged. Enter 0 to start empty.</p>' : ''}
    <div class="scenario">
      ${fields
        .map((field) => {
          const { id, max, toggle, initial = 0 } = field
          const name = conditionLabel(db, field)
          const value = p.conditions[id] ?? (toggle ? initial : '')
          const props = toggle
            ? `type="checkbox" ${value ? 'checked' : ''}`
            : `type="number" inputmode="numeric" min="0" max="${max}" step="1" placeholder="${field.initial ?? '–'}" value="${value}"`
          return `<label>${esc(name)}<input ${props} data-condition="${esc(id)}"></label>`
        })
        .join('')}
    </div>
  </details>`
}
