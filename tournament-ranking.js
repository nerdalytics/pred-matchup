import { buildLabel } from './ranking-labels.js'
import { buildTitle } from './tournament-labels.js'
import { art, esc, selected } from './ui.js'

const pool = { all: 'Cumulative duels', fit: 'Hero fit', profiles: 'Nine profiles' }
const pageSize = 30
const quantity = (n, noun, plural = `${noun}s`) => `${n.toLocaleString('en')} ${n === 1 ? noun : plural}`
const record = ({ wins, draws }) => `${quantity(wins, 'win')} · ${quantity(draws, 'draw')}`
export const fightRecord = (row) => `${record(row)} · ${quantity(row.played, 'fight')}`

// Keep the overall rank while filtering. Only expanded builds need all
// their gear and picks, even when the file contains many rounds of builds.
export function showRanking(db, root, report, preview, trial) {
  const rows = report.rows
    .filter((row) => row.played)
    .sort((a, b) => b.points - a.points || b.opponents - a.opponents || a.index - b.index)
  const hero = (row) => db.heroes.get(row.player.hero)
  const name = (row) => `${hero(row).name} · ${buildLabel(row.name)}`
  const rank = []
  for (const [i, row] of rows.entries()) {
    rank.push(i && row.points === rows[i - 1].points ? rank[i - 1] : i + 1)
  }

  const summary = report.processed
    ? `${quantity(rows.length, 'build')} shown · ${quantity(report.pairs, 'pairing')} available to compare. Scores include all ${quantity(report.processed.builds, 'build')} and ${quantity(report.processed.pairs, 'pairing')} tested.`
    : `${quantity(rows.length, 'build')} · ${quantity(report.pairs, 'pairing')}.`
  root.innerHTML = `<div class="build-ranking">
    <strong data-rank-status>${report.complete ? 'Complete' : 'Partial results'} · ${esc(pool[report.mode])} · ${report.seconds}s duels</strong>
    <p class="save-meta">${summary} Wins earn one point, draws half. Each opposing hero counts equally.${report.complete ? '' : ' Only tested builds appear. They may have faced different opponents.'}</p>
    <div data-rank-match aria-live="polite" tabindex="-1"></div>
    <label class="search"><input type="search" data-rank-filter aria-label="Filter rankings by hero" placeholder="Find a hero"></label>
    <div data-rank-list></div>
    <button class="secondary" data-rank-more>Show more builds</button>
    </div>`

  const filter = root.querySelector('[data-rank-filter]')
  const list = root.querySelector('[data-rank-list]')
  const more = root.querySelector('[data-rank-more]')
  const match = root.querySelector('[data-rank-match]')
  let picks = []
  let facedOnly = false
  let matches, cursor

  function append() {
    const next = matches.slice(cursor, cursor + pageSize)
    if (!matches.length) list.innerHTML = '<p class="save-none">No matching builds</p>'
    for (const i of next) {
      const row = rows[i]
      list.insertAdjacentHTML(
        'beforeend',
        `<div data-rank-row="${i}">
        <details>
          <summary>${art(hero(row), 'hero')}
            <span><strong>#${rank[i]} · ${row.points.toFixed(1)}%</strong>
              <span>${esc(hero(row).name)}</span>
              <span class="save-meta">${buildTitle(row.name)} · ${esc(row.player.role)}</span>
            </span>
          </summary>
          <div></div>
        </details>
        <button class="secondary" data-rank-compare="${esc(row.index)}" ${selected(picks.includes(i))} aria-label="Compare ${esc(name(row))}">Compare</button>
        </div>`,
      )
      const details = list.lastElementChild.querySelector('details')
      details.ontoggle = () => {
        if (!details.open || details.querySelector('button')) return
        details.querySelector('div').innerHTML = `<div class="save-card">
          <span>${fightRecord(row)} · ${quantity(row.opponents, 'opponent')}</span>
          ${preview(row.player)}
          <button class="primary" data-rank-open>Try in Heroes</button>
          </div>`
      }
    }
    cursor += next.length
    more.hidden = cursor >= matches.length
  }

  function search() {
    const text = filter.value.trim().toLowerCase()
    matches = rows.flatMap((row, i) => {
      if (!hero(row).name.toLowerCase().includes(text)) return []
      if (facedOnly && !report.lookup(rows[picks[0]].index, row.index)) return []
      return [i]
    })
    list.replaceChildren()
    cursor = 0
    append()
  }

  function compare() {
    if (!picks.length) {
      match.innerHTML =
        '<p class="save-meta">Tap a build for its gear or choose Compare on two builds to see their recorded duel.</p>'
      return
    }
    const [a, b] = picks.map((i) => rows[i])
    const score = b && a.player.hero !== b.player.hero && report.lookup(a.index, b.index)
    const result = score
      ? `${record(score)} · ${quantity(6 - score.wins - score.draws, 'loss', 'losses')}`
      : 'No recorded matchup for these builds.'
    const label = (i) => `#${rank[i]} ${esc(hero(rows[i]).name)} · ${buildTitle(rows[i].name)}`
    match.innerHTML = `<div class="save-current">
      <strong>${label(picks[0])}</strong>
      ${b ? `<span>vs ${label(picks[1])}</span><p data-rank-duel>${result}</p>` : '<p>Choose an opposing build below.</p>'}
      <button class="secondary" data-rank-faced ${selected(facedOnly)}>Only builds ${esc(hero(a).name)} faced</button>
      <div class="save-tools">
        ${score ? '<button class="secondary" data-rank-swap>Swap sides</button>' : ''}
        <button class="secondary" data-rank-clear>Clear</button>
      </div>
      </div>`
  }

  function select(next) {
    if (picks[0] !== next[0]) facedOnly = false
    picks = next
    if (picks.length === 1) filter.value = ''
    search()
    compare()
    match.focus({ preventScroll: true })
    match.scrollIntoView({ block: 'start' })
  }

  list.onclick = (e) => {
    const button = e.target.closest('[data-rank-open], [data-rank-compare]')
    if (!button) return
    const i = Number(button.closest('[data-rank-row]').dataset.rankRow)
    if (button.hasAttribute('data-rank-open')) trial(rows[i].player)
    else if (picks.includes(i)) select(picks.filter((n) => n !== i))
    else select(picks.length ? [picks[0], i] : [i])
  }
  match.onclick = (e) => {
    const button = e.target.closest('[data-rank-faced]')
    if (button) {
      facedOnly = !facedOnly
      button.setAttribute('aria-pressed', String(facedOnly))
      search()
    } else if (e.target.closest('[data-rank-clear]')) select([])
    else if (e.target.closest('[data-rank-swap]')) select(picks.toReversed())
  }
  more.onclick = append
  filter.oninput = search
  search()
  compare()
}

// Both local and shared standings use the best build to rank each hero.
// Keep the full set of cards lazy, especially for large saved tournaments.
export function showHeroScores(root, groups, preview, trial, extraStats) {
  const score = (n) => `${n.toFixed(1)}%`
  root.insertAdjacentHTML(
    'beforeend',
    `<label class="search"><input type="search" aria-label="Find a hero" placeholder="Find a hero"></label>
    <div data-hero-scores></div><p class="save-none" hidden>No matching heroes</p>`,
  )
  const list = root.querySelector('[data-hero-scores]')
  const search = root.querySelector('input')
  const empty = root.querySelector('.save-none')
  search.oninput = () => {
    const term = search.value.trim().toLowerCase()
    let count = 0
    for (const card of list.children) {
      card.hidden = !card.dataset.hero.includes(term)
      if (!card.hidden) count++
    }
    empty.hidden = count > 0
  }
  for (const { hero, rows } of groups.sort((a, b) => b.rows[0].points - a.rows[0].points)) {
    const card = document.createElement('details')
    card.dataset.hero = hero.name.toLowerCase()
    card.innerHTML = `<summary>${art(hero, 'hero')}<span>${esc(hero.name)}</span><b>${score(rows[0].points)}</b></summary><div></div>`
    card.ontoggle = () => {
      if (!card.open || card.querySelector('button')) return
      card.lastElementChild.innerHTML = rows
        .map(
          (row) => `
        <div class="save-card">
          <span class="save-title">${row.rank ? `#${row.rank} · ` : ''}${score(row.points)} · ${buildTitle(row.name)}</span>
          <span>${fightRecord(row)}${row.opponents ? ` · ${quantity(row.opponents, 'opponent')}` : ''}</span>
          ${extraStats?.(row) ?? ''}
          ${preview(row.player)}
          <button class="primary" data-trial-build="${row.index}">Try in Heroes</button>
        </div>`,
        )
        .join('')
    }
    card.onclick = (event) => {
      const button = event.target.closest('[data-trial-build]')
      if (button) trial(rows.find((row) => row.index === Number(button.dataset.trialBuild)).player)
    }
    list.append(card)
  }
}
