import { discontinuities } from './scripts/continuity.mjs'
import { abilities } from './stats.js'
import { esc } from './ui.js'
import { dialogHead } from './view.js'

const labels = { general: 'Base stats', ...abilities }
const cache = new Map()
const files = ['patch-history', 'history-legacy']

async function read(file) {
  if (!cache.has(file)) {
    const response = await fetch(`./data/${file}.json`)
    if (!response.ok) throw new Error('Patch data unavailable')
    cache.set(file, await response.json())
  }
  return cache.get(file)
}

function review(row, issues) {
  const notes = []
  if (row.source)
    notes.push(
      `<a href="${esc(row.source)}" rel="noopener" target="_blank">${row.confidence === 'community' ? 'Community · Wiki.gg' : 'Omeda · additional source'} ↗</a>`,
    )
  if (row.note) notes.push(esc(row.note))
  for (const issue of issues) {
    if (
      issue.version !== row.version ||
      issue.slot !== row.slot ||
      issue.stat !== row.stat ||
      issue.before !== row.before ||
      issue.after !== row.after
    )
      continue
    if (issue.withinRow) {
      notes.push(esc(issue.reason))
      continue
    }
    const ranks = issue.ranks.length ? ` · position ${issue.ranks.join(', ')}` : ''
    notes.push(
      `${esc(issue.reason)}${ranks}. <a href="${esc(issue.previousUrl)}" rel="noopener" target="_blank">${esc(issue.previousVersion)} ↗</a> reported ${esc(issue.previousAfter ?? 'removal')}.`,
    )
  }
  return notes.map((t) => `<small class="history-note">${t}</small>`).join('')
}

export function records(history, id, key, query, issues = []) {
  const groups = new Map()
  const terms = query
    .toLowerCase()
    .replace(/\bbas(?:e|ic)\s+attack\s+timer?\b/g, 'bat')
    .split(/\s+/)
  for (const row of history.heroes[id] ?? []) {
    if (key !== 'all' && row.slot !== key) continue
    const aliases = /\b(?:bat|bas(?:e|ic) attack time[r]?)\b/i.test(row.stat)
      ? 'bat basic attack timer base attack timer'
      : ''
    const text = [row.version, labels[row.slot], row.stat, row.before, row.after, aliases]
      .join(' ')
      .toLowerCase()
    if (!terms.every((term) => (term === 'bat' ? Boolean(aliases) : text.includes(term)))) continue
    if (!groups.has(row.version)) groups.set(row.version, [])
    groups.get(row.version).push(row)
  }
  return [...groups]
    .map(([version, rows]) => {
      const patch = history.patches[version]
      return `<section class="revision"><h3><a href="${esc(patch.url)}" rel="noopener" target="_blank">
      Patch ${esc(version)} ↗</a> ${esc(patch.date ?? '')}</h3>
      ${rows
        .map(
          (r) => `<div><span>${esc(labels[r.slot] ?? r.slot)} · ${esc(r.stat)}</span>
        <span>${r.before != null ? `${esc(r.before)} → ` : ''}<b>${esc(r.after ?? 'Removed')}</b></span>${review(r, issues)}</div>`,
        )
        .join('')}
    </section>`
    })
    .join('')
}

export async function showHistory(db, id, dialog, open) {
  open(
    dialogHead(`${db.heroes.get(id).name} · Patch history`) +
      `<div class="filters"><label class="search"><input id="history-search" type="search" placeholder="Search stats or patch number" aria-label="Search patch history"></label>
    <div class="chips"><select id="history-slot" aria-label="Ability filter"><option value="all">All attributes</option>
      ${Object.entries(labels)
        .map(([slot, label]) => `<option value="${slot}">${label}</option>`)
        .join('')}</select>
      <a class="reason" href="./patches.html?hero=${encodeURIComponent(id)}">Review gaps ↗</a></div></div>
      <div id="options" class="history">Loading changes…</div>`,
    true,
  )
  const box = dialog.querySelector('.history')
  const field = dialog.querySelector('#history-search')
  const filter = dialog.querySelector('#history-slot')
  const data = await Promise.allSettled(files.map(read))
  if (!box.isConnected) return
  const histories = data.filter((r) => r.status === 'fulfilled').map((r) => r.value)
  const patches = Object.assign({}, ...histories.map((h) => h.patches))
  const issues = discontinuities(...histories.map((h) => ({ heroes: { [id]: h.heroes[id] ?? [] } }))).map(
    (i) => ({
      ...i,
      previousUrl: i.previousSource ?? patches[i.previousVersion].url,
    }),
  )
  const filterRows = () => {
    const html = data
      .map((r) =>
        r.status === 'fulfilled'
          ? records(r.value, id, filter.value, field.value, issues)
          : '<p>Part of the history could not be loaded. Reopen to retry.</p>',
      )
      .join('')
    box.innerHTML = html || '<p>No matching changes.</p>'
    box.scrollTop = 0
  }
  field.oninput = filterRows
  filter.onchange = filterRows
  filterRows()
}
