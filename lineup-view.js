import { gearReport } from './gear-view.js'
import { canDirectAid } from './combat-effects.js'
import { choiceButton } from './choices.js'
import { scoreboardMatch } from './lanes.js'
import { allied, canDelay, normalizeGroup, seats, styles } from './lineup.js'
import { duelSeats, fightRanks } from './fight-profile.js'
import { choices } from './loadout.js'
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
  return sidesOf(scoreboardMatch(db, m)).map((side, i) =>
    side.length === 1 ? nameAt(db, m, side[0]) : i ? `${side.length} enemies` : `${side.length} allies`,
  )
}

function roleLabel(m, i) {
  if (i === 0) return m.role
  const player = m.players[i]
  return player.suggestedLane ? `${player.role} ?` : player.role
}

function face(db, m, group, i) {
  const hero = db.heroes.get(m.players[i].hero)
  const name = nameAt(db, m, i)
  const role = roleLabel(m, i)
  const on = group.seats.includes(i)
  const at = on && group.plans[i]?.at
  const caption = at ? `${role ? `${role} · ` : ''}+${at}s` : role || (hero ? 'Role open' : 'Sample')
  const assist = canDirectAid(m.players[i])
  const automatic = m.players[i].augment === 'court-of-roses'
  const plan = group.plans[i]
  const link = (seat, verb) => (on && group.seats.includes(seat) ? ` · ${verb} ${nameAt(db, m, seat)}` : '')
  const prefs = link(plan?.target, 'Focus') + (assist ? link(plan?.aid, 'Help') : '')
  return `<button type="button" class="fighter" ${on || hero ? 'data-linkable' : ''} ${assist ? 'data-can-aid' : ''} ${automatic ? 'data-auto-aid="Court of Roses automatically protects the nearest eligible ally."' : ''} aria-describedby="aim-hint" data-fighter="${i}" ${selected(on)}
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
  const follows = roleLabel(m, edit)
  const style = plan.style ?? 'auto'
  const wait = canDelay(group, edit)
  return `<details class="rules plans">
    <summary>Arrivals, targets & playstyle</summary>
    <div class="plan-controls">
      <div><small>Fighter</small>${choiceButton('Edit fighter', 'data-plan="edit"', entries(chosen), edit)}</div>
      <div><small>Target</small>${choiceButton('Priority target', 'data-plan="target"', { auto: 'Automatic', ...entries(others) }, target)}</div>
      ${canDirectAid(m.players[edit]) && allies.length ? `<div><small>${m.players[edit].augment === 'wardens-leash' ? 'Rescue' : 'Heal / shield'}</small>${choiceButton('Priority teammate', 'data-plan="aid"', { auto: 'Automatic', ...entries(allies) }, aid)}</div>` : ''}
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

export function boardContents(db, input) {
  const m = scoreboardMatch(db, input)
  const group = groupOf(m)
  const order = m.laneOrder ?? seats
  const stack = (start) =>
    `<div class="fighter-stack">${order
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
      <span class="pin-key">Preferred</span><span class="sim-key">Simulated</span><span class="aid-key">Ally support</span>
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
function arrow(from, to, preferred, order) {
  const aid = allied(from, to)
  const side = from < 5 ? 1 : -1
  const x = aid ? (side === 1 ? 30 : 0) : side === 1 ? 0 : 100
  const end = aid ? x : 100 - x
  const row = (i) => (order.indexOf(i) % 5) * 100 + 50
  const offset = aid ? Math.sign(row(to) - row(from)) * (preferred ? -12 : 12) : -side * (preferred ? 24 : 8)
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

function lanes(fighters, preferred, order = seats) {
  const content = { cross: '', left: '', right: '' }
  for (const { seat, target, aid } of fighters) {
    if (target >= 0) content.cross += arrow(seat, target, preferred, order)
    for (const recipient of aid)
      content[seat < 5 ? 'left' : 'right'] += arrow(seat, recipient.seat, preferred, order)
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
    m.laneOrder,
  )
}

export function targetLines(fighters, order) {
  return fighters ? lanes(fighters, false, order) : ''
}

const frequency = (rate) => {
  const count = Math.round(rate * 100)
  if (count === 0 && rate > 0) return '&lt;1%'
  if (count === 100 && rate < 1 - 1e-9) return '&gt;99%'
  return `${count}%`
}

// A timed reduction grants no shield HP. Report the recipient even when
// nobody attacked them. Zero grants can mean the spell was never learned.
function barrierReport(db, m, fighters) {
  return fighters
    .filter((f) => m.players[f.seat].augment === 'court-of-roses')
    .map((f) => {
      const p = m.players[f.seat]
      const links = (f.aid ?? []).filter((link) => link.barrier)
      let message
      if (!fightRanks(p, m.fight.peak).secondary) {
        message = 'Iron Rose unlearned. To start with it, set Secondary to rank 1.'
      } else if (!fighters.some((other) => other !== f && allied(f.seat, other.seat))) {
        message = 'Include a teammate to receive the barrier.'
      } else if (!links.length) {
        message = 'No ally received a barrier during these fights.'
      } else {
        const names = links.map((link) => `${esc(nameAt(db, m, link.seat))} ${frequency(link.barrier)}`)
        message = `Nearest ally protected in simulated fights · ${names.join(' · ')}`
      }
      const { augment } = choices(db, p)
      return `<p class="barrier-report fight-entry">${augment ? art(augment, 'augment') : ''}<span><b>${esc(seatLabel(db, m, f.seat))} · Court of Roses</b> ${message}</span></p>`
    })
    .join('')
}

function aidReport(db, m, f) {
  const amount = (value) => (value < 1 ? '&lt;1' : Math.round(value))
  return (f.aid ?? [])
    .map(({ seat, healing, shielding, barrier, rescue, revival }) => {
      const effects = []
      if (healing) effects.push(`${amount(healing)} healed`)
      if (shielding) effects.push(`${amount(shielding)} shield granted`)
      if (barrier) effects.push(`20% damage reduction for 5s in ${frequency(barrier)} of fights`)
      if (rescue) effects.push(`rescued in ${frequency(rescue)} of fights`)
      if (revival) effects.push(`revived in ${frequency(revival)} of fights`)
      return `<span class="aid-result">→ ${esc(nameAt(db, m, seat))} · ${effects.join(' · ')}</span>`
    })
    .join('')
}

function openingReport(db, hero, opening) {
  if (!hero || !opening) return ''
  const casts = opening.casts.map(({ slot, time, form }) => {
    const skill = db.abilities[hero][slot]
    const { name } = skill
    const names = form ? name.split('/') : [name]
    const ability = names.length === 2 ? names[Number(form === 'Melee' || form === 'Body')] : name
    return `<div>${art(skill, 'ability')}<span>${esc(ability)}${form ? ` · ${esc(form)}` : ''}</span><b>${time.toFixed(1)}s</b></div>`
  })
  return `<details class="opening-casts"><summary>Most common opening · ${Math.round(opening.share * 100)}%</summary>${casts.join('')}</details>`
}

// Combat records stable event IDs. Change their captions here so the same
// recorded frequencies can be shown with new wording.
const eventLabels = new Map([
  ['Refillable Potion', 'Used Refillable Potion'],
  ['Divine Potion', 'Used Divine Potion'],
])
const eventLabel = (id) => eventLabels.get(id) ?? id

export function fighterReport(db, m, fighters) {
  if (!fighters) return ''
  const pct = (n) => Math.round(n * 100)
  const delayed = fighters.filter((f) => m.fight.group?.plans[f.seat]?.at)
  return `${barrierReport(db, m, fighters)}
    ${delayed.length ? `<p>Joined before the fight ended · ${delayed.map((f) => `${esc(nameAt(db, m, f.seat))} ${pct(f.joined)}%`).join(' · ')}</p>` : ''}
    <details class="rules fighter-results"><summary>Ability combos, survival & crowd control</summary>
    <p class="tip">Held counts full disables. Roots and silences count separately outside those holds. Each effect shows the share of trials where it happened.</p>
    ${fighters.some((f) => m.players[f.seat].hero && f.opening) ? '<p class="tip">Openings show up to four casts, including misses. Times average seconds since arrival for that sequence.</p>' : ''}
    ${fighters
      .map(
        (f) => `<div class="fighter-result">
      <div>${m.players[f.seat].hero ? art(db.heroes.get(m.players[f.seat].hero), 'hero') : ''}<b class="${f.seat < 5 ? 'our-label' : 'their-label'}">${esc(nameAt(db, m, f.seat))}</b>${f.target >= 0 ? ` → ${esc(nameAt(db, m, f.target))}` : ''}</div>
      <strong>${pct(f.survived)}% alive</strong>
      <span>Held ${f.disabled.toFixed(1)}s · Longest chain ${f.longest.toFixed(1)}s</span>
      ${f.towerShots ? `<span>Tower · ${f.towerShots.toFixed(1)} shots · ${Math.round(f.towerDamage)} HP lost</span>` : ''}
      ${f.replicaShots ? `<span>Replica drew ${f.replicaShots.toFixed(1)} tower shots</span>` : ''}
      ${f.interrupted ? `<span>Root / silence ${f.interrupted.toFixed(1)}s</span>` : ''}
      <span>${Math.round(f.damage)} damage · ${Math.round(f.healing)} HP regained</span>
      ${
        m.players[f.seat].hero
          ? Object.entries(f.interactions ?? {})
              .map(([id, rate]) => [eventLabel(id), rate])
              .sort((a, b) => a[0].localeCompare(b[0]))
              .map(([event, rate]) => `<span>${esc(event)} · ${pct(rate)}%</span>`)
              .join('')
          : ''
      }
      ${gearReport(db, m.players[f.seat].hero, f.gear)}
      ${openingReport(db, m.players[f.seat].hero, f.opening)}
      ${aidReport(db, m, f)}
    </div>`,
      )
      .join('')}
    </details>`
}
