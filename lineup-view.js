import { canDirectAid } from './combat-effects.js'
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
  const assist = canDirectAid(m.players[i])
  const plan = group.plans[i]
  const link = (seat, verb) => (on && group.seats.includes(seat) ? ` · ${verb} ${nameAt(db, m, seat)}` : '')
  const prefs = link(plan?.target, 'Focus') + (assist ? link(plan?.aid, 'Help') : '')
  return `<button type="button" class="fighter" ${on || hero ? 'data-linkable' : ''} ${assist ? 'data-can-aid' : ''} aria-describedby="aim-hint" data-fighter="${i}" ${selected(on)}
    aria-label="${esc(seatLabel(db, m, i))} · ${esc(caption + prefs)}">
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
  const allies = chosen.filter((i) => i !== edit && allied(i, edit))
  const aid = allies.includes(plan.aid) ? plan.aid : 'auto'
  const target = others.includes(plan.target) ? plan.target : 'auto'
  const follows = edit === 0 ? m.role : m.players[edit].role
  const style = plan.style ?? 'auto'
  const wait = canDelay(group, edit)
  return `<details class="rules plans">
    <summary>Arrivals, targets & playstyle</summary>
    <div class="plan-controls">
      <div><small>Fighter</small>${choiceButton('Edit fighter', 'data-plan="edit"', entries(chosen), edit)}</div>
      <div><small>Target</small>${choiceButton('Priority target', 'data-plan="target"', { auto: 'Automatic', ...entries(others) }, target)}</div>
      ${canDirectAid(m.players[edit]) && allies.length ? `<div><small>${m.players[edit].augment==='wardens-leash'?'Rescue':'Heal / shield'}</small>${choiceButton('Priority teammate', 'data-plan="aid"', { auto: 'Automatic', ...entries(allies) }, aid)}</div>` : ''}
      <div><small>Playstyle</small>${choiceButton('Fighting style', 'data-plan="style"', styles, style)}</div>
    </div>
    <p>${style === 'protect' ? 'Protect the weakest ally. Prioritize healing and control when someone is hurt.' : style === 'pressure' ? 'Focus on vulnerable enemies. Use offensive skills first.' : `${esc(follows || 'Unknown role')} · Supports and natural healers protect allies. Other heroes attack nearby threats.`}</p>
    <label class="sim-slider"><span>Join fight after <output>${at}s</output></span>
      <input type="range" min="0" max="59" value="${at}" data-plan="at" aria-label="Join fight after" ${wait ? '' : 'disabled'}></label>
    <p>${wait ? 'Set a delay for a gank or rotation. A team wiped out before help arrives loses.' : 'One fighter per side must start at 0s. Add another or move a teammate to 0s to set a delay here.'}</p>
  </details>`
}

export function lineupSize(m) {
  const [ours, theirs] = sidesOf(m)
  return `${ours.length} vs ${theirs.length}`
}

export function boardContents(db, m) {
  const group = groupOf(m)
  const stack = (start) =>
    `<div class="fighter-stack">${seats
      .slice(start, start + 5)
      .map((i) => face(db, m, group, i))
      .join('')}</div>`
  return `<div class="lineup-board">
    ${stack(0)}
    <div class="fight-lines" aria-hidden="true">
      <div data-simulated></div>
      ${preferredLines(m, group)}
    </div>
    <svg class="drag-trace" aria-hidden="true" focusable="false"><path/><circle r="5"/></svg>
    ${stack(5)}
    </div>
    <div class="line-legend">
      <span class="pin-key">Preferred</span><span class="sim-key">Simulated</span><span class="aid-key">Heal / shield</span>
    </div>
    ${planPanel(db, m, group)}`
}

export function lineup(db, m) {
  return `<div class="duel">
    <div class="lineup-title"><small>Selected fight</small><strong data-size>${lineupSize(m)}</strong></div>
    <div data-duel-odds aria-live="polite"></div>
    <div class="lineup-tools" role="group" aria-label="Choose lineup">
      <button data-group-preset="auto">Auto 1v1</button>
      <button data-group-preset="known">Picked heroes</button>
      <button data-group-preset="all">All ten</button>
    </div>
    <div class="aim-guide"><p id="aim-hint">Tap to join or leave. Drag to an enemy to attack or an ally to help. Drag again to clear.</p><span data-drag-label role="status"></span></div>
    <div data-board>${boardContents(db, m)}</div>
    <div data-selected-result></div>
  </div>`
}

// All three lanes share the five scoreboard rows. The narrow outer lanes
// keep heal and shield arrows clear of opposing attacks, even on a phone.
function arrow(from, to, preferred) {
  const aid = allied(from, to)
  const side = from < 5 ? 1 : -1
  const x = aid ? (side === 1 ? 30 : 0) : side === 1 ? 0 : 100
  const end = aid ? x : 100 - x
  const row = (i) => (i % 5) * 100 + 50
  const offset = aid ? Math.sign(to - from) * (preferred ? -12 : 12) : -side * (preferred ? 24 : 8)
  const a = row(from) + offset
  const b = row(to) + offset
  const bend = a === b ? -side * 11 : 0
  const depth = aid ? (preferred ? 17 : 34) : 48
  // Steep paths need horizontal separation as well as vertical offsets.
  const shift = aid ? 0 : Math.sign(b - a) * (preferred ? 11 : -11)
  const hx = end - side * (aid ? 8 : 7)
  const type = preferred ? 'preferred' : 'simulated'
  const kind = aid ? 'aid' : from < 5 ? 'from-ally' : 'from-enemy'
  const d = `M ${x} ${a} C ${x + (aid ? -side : side) * depth + shift} ${a + bend}, ${end - side * depth + shift} ${b + bend}, ${end} ${b}`
  return `<g class="arrow ${kind}-link ${type}-link">
    <path class="${type} ${kind}" data-from="${from}" data-to="${to}" vector-effect="non-scaling-stroke" d="${d}"/>
    <path class="tip" vector-effect="non-scaling-stroke" d="M ${hx} ${b - 6} L ${end} ${b} L ${hx} ${b + 6}"/>
  </g>`
}

function lanes(fighters, preferred) {
  const content = { cross: '', left: '', right: '' }
  for (const { seat, target, aid } of fighters) {
    if (target >= 0) content.cross += arrow(seat, target, preferred)
    for (const recipient of aid)
      content[seat < 5 ? 'left' : 'right'] += arrow(seat, recipient.seat, preferred)
  }
  return Object.entries(content)
    .map(([lane, lines]) =>
      lines
        ? `<svg class="lane-${lane}" viewBox="0 0 ${lane === 'cross' ? 100 : 30} 500" preserveAspectRatio="none" focusable="false">${lines}</svg>`
        : '',
    )
    .join('')
}

function preferredLines(m, group) {
  return lanes(
    group.seats.map((seat) => {
      const plan = group.plans[seat]
      const target = group.seats.includes(plan?.target) ? plan.target : -1
      const aid = canDirectAid(m.players[seat]) && group.seats.includes(plan?.aid) ? [{ seat: plan.aid }] : []
      return { seat, target, aid }
    }),
    true,
  )
}

export function targetLines(fighters) {
  return fighters ? lanes(fighters, false) : ''
}

function aidReport(db, m, f) {
  const amount = (value) => (value < 1 ? '&lt;1' : Math.round(value))
  return (f.aid ?? [])
    .map(({ seat, healing, shielding }) => {
      const effects = []
      if (healing) effects.push(`${amount(healing)} healed`)
      if (shielding) effects.push(`${amount(shielding)} shield granted`)
      return `<span class="aid-result">→ ${esc(nameAt(db, m, seat))} · ${effects.join(' · ')}</span>`
    })
    .join('')
}

export function fighterReport(db, m, fighters) {
  if (!fighters) return ''
  const pct = (n) => Math.round(n * 100)
  const missing = fighters.filter((f) => !m.players[f.seat].hero).length
  const delayed = fighters.filter((f) => m.fight.group?.plans[f.seat]?.at)
  return `${missing ? `<p>${missing} sampled in this fight.</p>` : ''}
    ${delayed.length ? `<p>Joined before the fight ended · ${delayed.map((f) => `${esc(nameAt(db, m, f.seat))} ${pct(f.joined)}%`).join(' · ')}</p>` : ''}
    <details class="rules fighter-results"><summary>Ability combos, survival & crowd control</summary>
    ${fighters.some((f) => m.players[f.seat].hero && f.interactions) ? '<p>Ability percentages show how often each effect happened at least once in the selected fight.</p>' : ''}
    <p>Arrows point to the most frequent target. Held time includes full disables. Roots and silences count separately when they don’t overlap a full disable. Averages include every trial.</p>
    ${fighters
      .map(
        (f) => `<div class="fighter-result">
      <div><b class="${f.seat < 5 ? 'our-label' : 'their-label'}">${esc(nameAt(db, m, f.seat))}</b>${f.target >= 0 ? ` → ${esc(nameAt(db, m, f.target))}` : ''}</div>
      <strong>${pct(f.survived)}% alive</strong>
      <span>Held ${f.disabled.toFixed(1)}s · Longest chain ${f.longest.toFixed(1)}s</span>
      ${f.interrupted ? `<span>Root / silence ${f.interrupted.toFixed(1)}s</span>` : ''}
      <span>${Math.round(f.damage)} damage · ${Math.round(f.healing)} HP regained</span>
      ${
        m.players[f.seat].hero
          ? Object.entries(f.interactions ?? {})
              .sort((a, b) => a[0].localeCompare(b[0]))
              .map(([event, rate]) => `<span>${esc(event)} · ${pct(rate)}%</span>`)
              .join('')
          : ''
      }
      ${aidReport(db, m, f)}
    </div>`,
      )
      .join('')}
    </details>`
}
