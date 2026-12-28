import { blessingCoverage } from './blessing-catalog.js'
import { questionsFor } from './coverage-questions.js'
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
  const review = coverageFor(type, entry)
  return !review.sourceGap && questionsFor(type, entry.id).some((q) => q.kind === 'source')
    ? { ...review, sourceGap: true }
    : review
}

// Bind generated warnings by mechanic. Reordering the catalogue or a skill's
// damage rows must not change a public reference.
const references = {
  'adele:basic:Acacia true damage': [1, 2],
  'adele:ultimate:cooldown': [4],
  'countess:ultimate:Feast before modifiers': [11],
  'kwang:alternative:cost': [16],
  'narbash:secondary:cooldown': [17],
  'neon:ultimate:Recast explosion': [18],
  'sevarog:primary:cooldown': [19],
  'steel:basic:Light': [21],
  'steel:basic:Heavy': [22],
  'twinblast:basic:Per bullet': [24],
}
function referenceLabel(hero, slot, component) {
  return references[`${hero}:${slot}:${component}`]?.map((n) => `#${n} `).join('') ?? ''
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
      gaps.push(
        `${referenceLabel(heroId, slot, row.label)}Partial scaling · ${skill} · ${row.label}. ${reason || 'The formula is incomplete.'}`,
      )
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
        `${referenceLabel(heroId, slot, key)}Sources differ · ${name} · Base ${key}. Combat data lists ${display(base)}${unit}. Patch ${row.version} lists ${display(row.values)}${unit}.`,
      )
    }
  }
  return gaps
}

export function heroGaps(db, id) {
  return [...scalingGaps(db, id), ...timingGaps(db, id)]
}

const questionLabels = { source: 'Source gap', estimate: 'Estimate', resolved: 'Resolved' }
const statusFilters = {
  ...coverageLabels,
  open: 'Open questions',
  likely: 'Likely answers',
  source: 'Source gaps',
  estimate: 'Estimates',
  resolved: 'Resolved',
}

export function questionLinks(type, id) {
  return questionsFor(type, id)
    .map(
      ({ number, title }) =>
        ` <button type="button" class="question-link" data-do="coverage" data-coverage-number="${number}" aria-label="Question #${number} · ${esc(title)}">#${number}</button>`,
    )
    .join('')
}

function questionCard({ number, kind, title, detail, sources, likely }) {
  const links =
    sources
      ?.map(([label, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)} ↗</a>`)
      .join(' ') ?? ''
  return `<details class="coverage-question" data-question="${number}" data-kind="${kind}"${likely ? ' data-likely' : ''}>
    <summary><span>#${number}${likely ? ' · Likely' : kind === 'resolved' ? ' · Resolved' : ''}</span> ${esc(title)}</summary>
    <p>${kind === 'resolved' ? '' : `<strong>${questionLabels[kind]}</strong> · `}${esc(detail)}</p>
    <div class="question-actions">${links}
      <button type="button" class="quiet" data-copy-question="${number}">Copy link to #${number}</button>
    </div>
    <span role="status"></span>
  </details>`
}

// Walk the game catalog so new entries remain visible before review.
function catalogRows(db) {
  const rows = []
  function add(type, entry, owner) {
    const { status, note, sourceGap } = coverageFor(type, entry)
    const category = owner ? `${owner} · ${types[type]}` : types[type]
    const gaps = type === 'hero' ? heroGaps(db, entry.id) : []
    const questions = questionsFor(type, entry.id)
    const hasGap = sourceGap || gaps.length || questions.some((q) => q.kind === 'source')
    rows.push(`<li data-coverage-row data-type="${type}" data-status="${status}"${hasGap ? ' data-source-gap' : ''}>
      ${art(entry, type)}<div class="coverage-copy">
      <div><strong>${esc(entry.name)}</strong> <b>${coverageLabels[status]}</b></div>
      <span>${esc(category)}${hasGap ? ' · Source gap' : ''}</span>
      <p>${esc(note)}</p>
      ${questions.map(questionCard).join('')}
      ${gaps.length ? `<details class="coverage-evidence"><summary>Formula and source notes</summary>${gaps.map((gap) => `<p>${esc(gap)}</p>`).join('')}</details>` : ''}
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
        placeholder="Search #, names or notes" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <details class="rules">
        <summary data-coverage-summary>Filter by type or status</summary>
        ${filters('type', 'Type', types)}
        ${filters('status', 'Status', statusFilters)}
      </details>
      <details class="rules">
        <summary>What the labels mean</summary>
        <p>Open a numbered question to see what would settle it. Share the number, game patch and a clip, screenshot or source. Type <b>#4</b> to find that question again.</p>
        <p><b>Likely answers</b> remain open. The sources favor one answer but still disagree. <b>Estimates</b> need measurements. <b>Resolved</b> means sources answer the question. A documented effect can still be missing from the fight.</p>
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

async function copyQuestion(button) {
  const card = button.closest('[data-question]')
  const message = card.querySelector('[role=status]')
  // Drop the match, selected hero and filters from the shared URL.
  const url = new URL(location.pathname, location.origin)
  url.hash = `coverage/${button.dataset.copyQuestion}`
  try {
    await navigator.clipboard.writeText(url.href)
    message.textContent = 'Link copied.'
  } catch {
    const field = document.createElement('input')
    field.type = 'url'
    field.readOnly = true
    field.value = url.href
    field.setAttribute('aria-label', 'Question link')
    message.replaceChildren('Copy this link', field)
    field.focus()
    field.select()
  }
}

function matchesStatus(node, status) {
  if (!status) return true
  if (status === 'likely') return node.querySelector('[data-likely]')
  if (status === 'source') return node.hasAttribute('data-source-gap')
  if (status === 'open')
    return node.hasAttribute('data-source-gap') || node.querySelector('[data-kind=estimate]')
  if (status === 'estimate' || status === 'resolved') return node.querySelector(`[data-kind="${status}"]`)
  return status === node.dataset.status
}

export function bindCoverage(dialog, reference) {
  const controls = dialog.querySelector('.coverage-controls')
  const query = controls.querySelector('input')
  const summary = controls.querySelector('[data-coverage-summary]')
  const list = dialog.querySelector('.coverage-list')
  const count = dialog.querySelector('output')
  const rows = Array.from(list.children, (node) => ({
    node,
    text: searchText(node.querySelector('.coverage-copy').textContent),
    cards: Array.from(node.querySelectorAll('[data-question]')),
  }))
  const current = { type: '', status: '' }
  let previousNumber
  function update() {
    const value = query.value.trim()
    const ref = value.match(/^#(\d+)(?:\s|$)|^(\d+)$/)
    const number = ref?.[1] ?? ref?.[2]
    if (previousNumber && previousNumber !== number) {
      for (const card of list.querySelectorAll(`[data-question="${previousNumber}"]`)) {
        card.open = false
        card.querySelector('[role=status]').replaceChildren()
      }
    }
    previousNumber = number
    const terms = value
      .slice(ref?.[0].length ?? 0)
      .split(/\s+/)
      .map(searchText)
      .filter(Boolean)
    list.classList.toggle('specific-question', Boolean(number))
    const visible = new Set()
    let matches = 0
    for (const { node, text, cards } of rows) {
      node.hidden = Boolean(
        (current.type && current.type !== node.dataset.type) ||
          !matchesStatus(node, current.status) ||
          !terms.every((term) => text.includes(term)),
      )
      if (node.hidden) continue
      let found = false
      for (const card of cards) {
        const { question, kind } = card.dataset
        card.hidden = Boolean(
          (number && question !== number) ||
            (current.status === 'open' && kind === 'resolved') ||
            (current.status === 'likely' && !card.hasAttribute('data-likely')) ||
            (Object.hasOwn(questionLabels, current.status) && current.status !== kind),
        )
        if (card.hidden) continue
        if (number) card.open = true
        visible.add(question)
        found = true
      }
      if (number && !found) node.hidden = true
      else matches++
    }
    const total = visible.size
    count.textContent = matches
      ? `${matches} of ${rows.length} entries${total ? ` · ${total}${total === 1 ? ' question' : ' questions'}` : ''}`
      : 'No matches. Try another number, name or filter.'
    list.scrollTop = 0
  }
  query.oninput = update
  list.onclick = (event) => {
    const button = event.target.closest('[data-copy-question]')
    if (button) copyQuestion(button)
  }
  for (const key of ['type', 'status']) {
    const attr = `data-coverage-${key}`
    const buttons = controls.querySelectorAll(`[${attr}]`)
    for (const button of buttons)
      button.onclick = () => {
        current[key] = button.getAttribute(attr)
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === button))
        summary.textContent =
          [types[current.type], statusFilters[current.status]].filter(Boolean).join(' · ') ||
          'Filter by type or status'
        update()
      }
  }
  if (Object.hasOwn(statusFilters, reference))
    controls.querySelector(`[data-coverage-status="${reference}"]`).click()
  else {
    if (reference) query.value = `#${reference}`
    update()
  }
}
