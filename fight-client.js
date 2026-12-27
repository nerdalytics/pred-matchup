import { fightResults, hasDuel } from './fight-view.js'
import { scoreboardMatch } from './lanes.js'

let worker,
  latest,
  revision = 0,
  job,
  lastKey,
  lastResult,
  queued

function fillReport(node, html) {
  const expanded = node.hasAttribute('data-reopen') || node.querySelector('details')?.open
  node.removeAttribute('data-reopen')
  node.innerHTML = html
  const details = node.querySelector('details')
  if (expanded && details) details.open = true
}

function paint(db, match, result) {
  const panel = document.querySelector('.fight')
  if (!panel) return
  panel.removeAttribute('aria-busy')
  const rows = fightResults(db, match, result)
  panel.querySelector('[data-team-odds]').innerHTML = rows.team
  panel.querySelector('[data-duel-odds]').innerHTML = rows.duel
  const note = panel.querySelector('[data-completeness]')
  note.textContent = rows.note
  note.classList.toggle('low-confidence', rows.lowConfidence)
  panel.querySelector('[data-simulated]').innerHTML = rows.lines
  fillReport(panel.querySelector('[data-selected-result]'), rows.players)
  fillReport(panel.querySelector('[data-fight-summary]'), rows.summary)
}

function launch() {
  if (!queued || job) return
  const { db, match, id } = queued
  queued = null
  job = id
  const first = !worker
  if (first) {
    worker = new Worker(new URL('./fight-worker.js', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }) => {
      job = null
      if (data.id === revision) {
        lastKey = latest.key
        lastResult = data.result
        paint(latest.db, latest.match, lastResult)
      }
      launch()
    }
    worker.onerror = () => {
      job = null
      worker.terminate()
      worker = null
      document.querySelector('.fight')?.removeAttribute('aria-busy')
      document.querySelector('[data-fight-summary]')?.replaceChildren()
      document.querySelector('[data-selected-result]')?.replaceChildren()
      for (const field of document.querySelectorAll('[data-team-odds],[data-duel-odds]'))
        field.textContent = 'Simulation unavailable'
    }
  }
  worker.postMessage({ db: first ? db : null, match, id })
}

let timer
export function refreshFight(db, input, boardEdit = false) {
  const panel = document.querySelector('.fight')
  if (!panel) return
  const match = scoreboardMatch(db, input)
  panel.toggleAttribute('data-duel-preview', hasDuel(match))
  const { players, role, bans, active, fight } = match
  // Switching the plan editor alone never changes a trial.
  const group = fight.group && { seats: fight.group.seats, plans: fight.group.plans }
  const key = JSON.stringify([players, role, bans, active, { ...fight, group, expanded: false }])
  revision++
  queued = null
  clearTimeout(timer)
  const empty =
    !players.some((p) => p.hero || p.crest || p.eternal || p.role || p.items.some(Boolean)) &&
    !bans.some(Boolean) &&
    !fight.group &&
    !fight.objectives?.prime &&
    !fight.objectives?.mini &&
    !fight.objectives?.primal &&
    fight.objectives?.us !== 3 &&
    fight.objectives?.them !== 3 &&
    JSON.stringify(fight.sides[0]) === JSON.stringify(fight.sides[1])
  if (empty || key === lastKey) return paint(db, match, empty ? null : lastResult)
  latest = { key, db, match, id: revision }
  queued = latest
  if (!boardEdit) panel.querySelector('[data-team-odds]').textContent = 'Simulating…'
  panel.querySelector('[data-duel-odds]').textContent = 'Comparing…'
  panel.setAttribute('aria-busy', 'true')
  panel.querySelector('[data-simulated]').replaceChildren()
  if (boardEdit) launch()
  else timer = setTimeout(launch, 140)
}

export function changeFight(db, m, field) {
  const { fight: key, side, unit } = field.dataset
  const options = side ? m.fight.sides[Number(side)] : m.fight
  if (field.type === 'range') {
    options[key] = Number(field.value)
    field.closest('label').querySelector('output').textContent = field.value + unit
    if (key === 'seconds') document.querySelector('[data-duration]').textContent = `${field.value}s`
  } else if (field.type === 'checkbox') options[key] = field.checked
  else if (key === 'ally' || key === 'enemy')
    options[key] = field.value === 'auto' ? -1 : Number(field.value.slice(1))
  else options[key] = field.value
  refreshFight(db, m)
}
