import { choiceButton } from './choices.js'
import { allied, canDelay, normalizeGroup, seats, styles } from './lineup.js'
import { duelSeats } from './fight-profile.js'
import { art, esc, selected } from './ui.js'

export const nameAt = (db, m, i) =>
  db.heroes.get(m.players[i].hero)?.name || (i === 0 ? 'You' : i < 5 ? `Ally ${i}` : `Enemy ${i - 4}`)
const seatLabel = (db, m, i) => {
  const who = nameAt(db, m, i)
  if (!m.players[i].hero) return who
  const label = i === 0 ? 'You' : i < 5 ? `Ally ${i}` : `Enemy ${i - 4}`
  return `${label} · ${who}`
}
const groupOf = (m) => m.fight.group ?? normalizeGroup({ seats: duelSeats(m) })

export function sidesOf(m) {
  const { seats: picks } = groupOf(m)
  return [picks.filter((i) => i < 5), picks.filter((i) => i >= 5)]
}

export function matchupNames(db, m) {
  return sidesOf(m).map((side, i) =>
    side.length === 1 ? nameAt(db, m, side[0]) : i ? `${side.length} enemies` : `${side.length} allies`,
  )
}

function face(db, m, group, i) {
  const hero = db.heroes.get(m.players[i].hero)
  const name = nameAt(db, m, i)
  const role = i === 0 ? m.role : m.players[i].role
  const on = group.seats.includes(i)
  const at = on && group.plans[i]?.at
  const caption = at ? `+${at}s` : hero ? role || 'Role open' : role || 'Sample'
  return `<button type="button" class="fighter" data-fighter="${i}" ${selected(on)}
    aria-label="${esc(seatLabel(db, m, i))} · ${esc(caption)}">
    ${hero ? art(hero) : '<span class="unpicked">?</span>'}
    <span class="fighter-name"><b>${esc(name)}</b><span>${on ? '✓' : '＋'} ${esc(caption)}</span></span>
  </button>`
}

function planPanel(db, m, group) {
  const { edit, plans, seats: chosen } = group
  const plan = plans[edit] ?? {}
  const at = plan.at ?? 0
  const entries = (picks) => Object.fromEntries(picks.map((i) => [i, seatLabel(db, m, i)]))
  const others = chosen.filter((i) => !allied(i, edit))
  const target = others.includes(plan.target) ? plan.target : 'auto'
  const follows = edit === 0 ? m.role : m.players[edit].role
  const style = plan.style ?? 'auto'
  const wait = canDelay(group, edit)
  return `<details class="rules plans">
    <summary>Arrivals, targets & playstyle</summary>
    <div class="plan-controls">
      <div><small>Fighter</small>${choiceButton('Edit fighter', 'data-plan="edit"', entries(chosen), edit)}</div>
      <div><small>Target</small>${choiceButton('Priority target', 'data-plan="target"', { auto: 'Automatic', ...entries(others) }, target)}</div>
      <div><small>Playstyle</small>${choiceButton('Fighting style', 'data-plan="style"', styles, style)}</div>
    </div>
    <p>${style === 'protect' ? 'Protect the weakest ally. Prioritize healing and control when someone is hurt.' : style === 'pressure' ? 'Focus on vulnerable enemies. Use offensive skills first.' : `${esc(follows || 'Unknown role')} · Supports and natural healers protect allies. Other heroes attack nearby threats.`}</p>
    <label class="sim-slider"><span>Join fight after <output>${at}s</output></span>
      <input type="range" min="0" max="59" value="${at}" data-plan="at" aria-label="Join fight after" ${wait ? '' : 'disabled'}></label>
    <p>${wait ? 'Set a delay for a gank or rotation. A team wiped out before help arrives loses.' : 'One fighter per side must start at 0s. Add another or move a teammate to 0s to set a delay here.'}</p>
  </details>`
}

export function lineup(db, m) {
  const group = groupOf(m)
  const [ours, theirs] = sidesOf(m)
  const sides = [0, 5].map(
    (start) =>
      `<div class="fighter-stack">${seats
        .slice(start, start + 5)
        .map((i) => face(db, m, group, i))
        .join('')}</div>`,
  )
  return `<div class="duel">
    <div class="lineup-title"><small>Selected fight</small><strong data-size>${ours.length} vs ${theirs.length}</strong></div>
    <div data-duel-odds aria-live="polite"></div>
    <div class="lineup-tools" role="group" aria-label="Choose lineup">
      <button data-group-preset="auto">Auto 1v1</button>
      <button data-group-preset="known">Picked heroes</button>
      <button data-group-preset="all">All ten</button>
    </div>
    <p>Tap fighters to include or remove them. Empty seats draw a hero for each trial.</p>
    <div class="lineup-board">${sides[0]}<div class="fight-lines" aria-hidden="true"></div>${sides[1]}</div>
    <p class="line-legend"><span>Allies →</span> Most frequent targets <span>← Enemies</span></p>
    ${planPanel(db, m, group)}
    <div data-selected-result></div>
  </div>`
}

// Five equally tall rows on each side. Draw separate curves for each direction
// even when two heroes target one another. The report is the text equivalent.
export function targetLines(fighters) {
  if (!fighters) return ''
  return `<svg viewBox="0 0 100 500" preserveAspectRatio="none" focusable="false">${fighters
    .map(({ seat, target }) => {
      if (target < 0) return ''
      const ally = seat < 5
      const from = ally ? 0 : 100
      const to = 100 - from
      const offset = ally ? -9 : 9
      const y = (seat % 5) * 100 + 50 + offset
      const end = (target % 5) * 100 + 50 + offset
      const bend = y === end ? offset * 2 : 0
      return `<path class="${ally ? 'from-ally' : 'from-enemy'}" vector-effect="non-scaling-stroke" d="M ${from} ${y} C ${0.44 * to + 0.56 * from} ${y + bend}, ${0.44 * from + 0.56 * to} ${end + bend}, ${to} ${end} m ${ally ? -7 : 7} -6 L ${to} ${end} l ${ally ? -7 : 7} 6"/>`
    })
    .join('')}</svg>`
}

export function fighterReport(db, m, fighters) {
  if (!fighters) return ''
  const pct = (n) => Math.round(n * 100)
  const missing = fighters.filter((f) => !m.players[f.seat].hero).length
  const delayed = fighters.filter((f) => m.fight.group?.plans[f.seat]?.at)
  return `${missing ? `<p>${missing} sampled in this fight.</p>` : ''}
    ${delayed.length ? `<p>Joined before the fight ended · ${delayed.map((f) => `${esc(nameAt(db, m, f.seat))} ${pct(f.joined)}%`).join(' · ')}</p>` : ''}
    <details class="rules fighter-results"><summary>Survival & crowd control</summary>
    <p>Averages across all trials. Held time counts full disables. Longest chain measures uninterrupted time held. Roots and silences count only outside full disables. Survival counts fighters present and alive at the end.</p>
    ${fighters
      .map(
        (f) => `<div class="fighter-result">
      <div><b class="${f.seat < 5 ? 'our-label' : 'their-label'}">${esc(nameAt(db, m, f.seat))}</b>${f.target >= 0 ? ` → ${esc(nameAt(db, m, f.target))}` : ''}</div>
      <strong>${pct(f.survived)}% alive</strong>
      <span>Held ${f.disabled.toFixed(1)}s · Longest chain ${f.longest.toFixed(1)}s</span>
      ${f.interrupted ? `<span>Root / silence ${f.interrupted.toFixed(1)}s</span>` : ''}
      <span>${Math.round(f.damage)} damage · ${Math.round(f.healing)} healing</span>
    </div>`,
      )
      .join('')}
    </details>`
}
