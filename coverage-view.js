import { blessingCoverage } from './blessing-catalog.js'
import { crestCoverage } from './crest-coverage.js'
import { augmentCoverage } from './fight-scope.js'
import { heroCoverage } from './hero-coverage.js'
import { categoryIcon, icon } from './icons.js'
import { itemCoverage } from './item-coverage.js'
import { searchText } from './match.js'
import { art, esc, selected } from './ui.js'

export const coverageLabels = {
  modeled: 'Modeled',
  partial: 'Partial',
  stats: 'Build stats',
  outside: 'Outside combat',
  unmodeled: 'Omitted',
  unreviewed: 'Unreviewed',
}

const types = {
  hero: 'Hero',
  augment: 'Augment',
  item: 'Item',
  crest: 'Crest',
  eternal: 'Eternal',
  minor: 'Minor blessing',
}
const reviews = {
  hero: heroCoverage,
  item: itemCoverage,
  crest: crestCoverage,
  eternal: blessingCoverage,
  minor: blessingCoverage,
}

export function coverageFor(type, entry) {
  const review = entry && (type === 'augment' ? augmentCoverage(entry) : reviews[type]?.[entry.id])
  return review?.note && Object.hasOwn(coverageLabels, review.status)
    ? review
    : { status: 'unreviewed', note: 'No review yet. The effect on fight estimates is unknown.' }
}

export function choiceCoverage(type, entry, hero) {
  if (hero === 'eden' && entry.id === 'mechadrive')
    return {
      status: 'partial',
      note: 'Basic hits can reduce Zero Shift’s cooldown in Auto. The time between casts usually exceeds the switch cooldown.',
    }
  return coverageFor(type, entry)
}

// Match calculate() in scaling.js. A missing term in the reference formula
// can still have a separate rule in the hero's combat code.
export function scalingGaps(db, heroId) {
  const gaps = []
  for (const [slot, rows] of Object.entries(db.scaling?.[heroId] ?? {})) {
    const skill = db.abilities?.[heroId]?.[slot]?.name ?? slot
    for (const row of rows) {
      if (row.base != null && !row.partial) continue
      const missing = row.base == null ? 'The base value is unknown.' : ''
      const reason = [missing, row.note].filter(Boolean).join(' ')
      gaps.push(`Partial scaling · ${skill} · ${row.label}. ${reason || 'The formula is incomplete.'}`)
    }
  }
  return gaps
}

// Compare base arrays, before haste, rank selection or gear. A single
// patch value can cover every rank. Differences are evidence to review.
export function timingGaps(db, heroId) {
  const gaps = []
  for (const [slot, values] of Object.entries(db.combat?.[heroId] ?? {})) {
    const name = db.abilities?.[heroId]?.[slot]?.name ?? slot
    for (const key of ['cooldown', 'cost']) {
      const row = db.timings?.heroes?.[heroId]?.[slot]?.[key]
      const base = values[key]
      if (!row?.values?.length || !base?.length) continue
      if (!base.some((n, i) => n !== row.values[Math.min(i, row.values.length - 1)])) continue
      const display = (list) => (list.every((v) => v === list[0]) ? list[0] : list.join('/'))
      const unit = key === 'cooldown' ? 's' : ''
      gaps.push(
        `Sources differ · ${name} · Base ${key}. Combat data lists ${display(base)}${unit}. Patch ${row.version} lists ${display(row.values)}${unit}.`,
      )
    }
  }
  return gaps
}

export function heroGaps(db, id) {
  return [...scalingGaps(db, id), ...timingGaps(db, id)]
}

// Walk the game catalog so new entries remain visible before review.
function catalogRows(db) {
  const rows = []
  function add(type, entry, owner) {
    const { status, note, sourceGap } = coverageFor(type, entry)
    const category = owner ? `${owner} · ${types[type]}` : types[type]
    const gaps = type === 'hero' ? heroGaps(db, entry.id) : []
    rows.push(`<li data-coverage-row data-type="${type}" data-status="${status}"${sourceGap || gaps.length ? ' data-source-gap' : ''}>
      ${art(entry, type)}<div class="coverage-copy">
      <div><strong>${esc(entry.name)}</strong> <b>${coverageLabels[status]}</b></div>
      <span>${esc(category)}${sourceGap || gaps.length ? ' · Source gap' : ''}</span>
      <p>${esc(note)}</p>
      ${gaps.map((gap) => `<p>${esc(gap)}</p>`).join('')}
      </div></li>`)
  }
  for (const hero of db.heroes.values()) {
    add('hero', hero)
    for (const entry of db.augments[hero.id] ?? []) add('augment', entry, hero.name)
  }
  for (const entry of db.items.values()) add(entry.tier === 'crest' ? 'crest' : 'item', entry)
  for (const deity of db.eternals.values()) {
    add('eternal', deity)
    for (const group of db.blessings.eternals[deity.id]?.minor ?? [])
      for (const entry of group) add('minor', entry, deity.name)
  }
  return rows
}

function filters(key, label, options) {
  const buttons = Object.entries({ '': 'All', ...options })
    .map(
      ([id, name]) =>
        `<button type="button" data-coverage-${key}="${id}" ${selected(!id)}>${key === 'type' ? categoryIcon(id || 'all', 15) : ''}${esc(name)}</button>`,
    )
    .join('')
  return `<fieldset><legend>${label}</legend><div>${buttons}</div></fieldset>`
}

export function coverageDialog(db) {
  const rows = catalogRows(db)
  return `<div class="picker-controls coverage-controls">
    <div class="row dialog-head">
      <h2 id="dialog-title">Simulation coverage</h2>
      <button class="quiet" type="button" data-do="close" aria-label="Close">${icon('close')}</button>
    </div>
    <div class="coverage-tools">
      <label class="search">${icon('search')}<input type="search" aria-label="Search simulation coverage"
        placeholder="Search names or notes" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <details class="rules">
        <summary data-coverage-summary>Filter by type or status</summary>
        ${filters('type', 'Type', types)}
        ${filters('status', 'Status', { ...coverageLabels, source: 'Source gaps' })}
      </details>
      <details class="rules">
        <summary>What the labels mean</summary>
        <p><b>Modeled</b> means the fight applies the listed effect. <b>Partial</b> marks missing or estimated mechanics.</p>
        <p><b>Build stats</b> covers calculated bonuses. <b>Outside combat</b> covers effects such as gold or minion kills. Equipped stats still count.</p>
        <p><b>Omitted</b> marks a missing combat rule. <b>Unreviewed</b> means coverage is unknown.</p>
        <p><b>Source gaps</b> collects flagged missing values, ambiguous descriptions and conflicting sources. Other gaps may still exist.</p>
        <p><b>Partial scaling</b> flags an incomplete ability formula. Some effects have separate fight rules.</p>
        <a href="https://github.com/nerdalytics/pred-matchup/blob/main/data/combat.md#coverage" target="_blank" rel="noopener">Sources and assumptions ↗</a>
      </details>
    </div>
  </div>
  <div class="coverage-results">
    <output aria-live="polite">${rows.length} entries</output>
    <ul class="coverage-list" tabindex="0" aria-label="Simulation coverage results">${rows.join('')}</ul>
  </div>`
}

export function bindCoverage(dialog) {
  const controls = dialog.querySelector('.coverage-controls')
  const query = controls.querySelector('input')
  const summary = controls.querySelector('[data-coverage-summary]')
  const list = dialog.querySelector('.coverage-list')
  const count = dialog.querySelector('output')
  const rows = Array.from(list.children, (node) => ({ node, text: searchText(node.querySelector('.coverage-copy').textContent) }))
  const current = { type: '', status: '' }
  function update() {
    const terms = query.value.split(/\s+/).map(searchText).filter(Boolean)
    let matches = 0
    for (const { node, text } of rows) {
      node.hidden = Boolean(
        (current.type && current.type !== node.dataset.type) ||
          (current.status === 'source'
            ? !node.hasAttribute('data-source-gap')
            : current.status && current.status !== node.dataset.status) ||
          !terms.every((term) => text.includes(term)),
      )
      if (!node.hidden) matches++
    }
    count.textContent = matches
      ? `${matches} of ${rows.length} entries`
      : 'No matches. Try another name or filter.'
    list.scrollTop = 0
  }
  query.oninput = update
  for (const key of ['type', 'status']) {
    const attr = `data-coverage-${key}`
    const buttons = controls.querySelectorAll(`[${attr}]`)
    for (const button of buttons)
      button.onclick = () => {
        current[key] = button.getAttribute(attr)
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === button))
        summary.textContent =
          [types[current.type], current.status === 'source' ? 'Source gaps' : coverageLabels[current.status]]
            .filter(Boolean)
            .join(' · ') || 'Filter by type or status'
        update()
      }
  }
}
