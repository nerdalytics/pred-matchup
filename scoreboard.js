import { icon } from './icons.js'
import { lanes, laneSeats } from './lanes.js'
import { choices } from './loadout.js'
import { who } from './profile.js'
import { art, esc, selected } from './ui.js'

function participant(db, m, seat, lane) {
  const p = m.players[seat]
  const hero = db.heroes.get(p.hero)
  const name = hero?.name ?? who(seat)
  const role = seat ? p.role : m.role
  const confirmed = !p.suggestedLane && lane === role
  const items = p.items.map((id) => db.items.get(id))
  const count = items.filter(Boolean).length
  const label = [who(seat), hero?.name, `${count} item${count === 1 ? '' : 's'}`].filter(Boolean).join(' · ')
  const crest = db.items.get(p.crest)
  const eternal = db.eternals.get(p.eternal)
  const { augment } = choices(db, p)
  const picks = Object.entries({ eternal, crest, augment }).filter(([, entry]) => entry)
  const emblems = picks.map(([key, entry]) => art(entry, p.planned?.[key] ? `${key} proposal` : key)).join('')
  const details = [
    `${lane}${confirmed ? '' : ' suggested'}`,
    ...picks.map(([key, entry]) => `${p.planned?.[key] ? 'Proposed ' : ''}${key} · ${entry.name}`),
    hero && 'Drag the portrait or use the up and down arrow keys to swap lanes.',
  ].filter(Boolean).join('. ')
  const inventory = items
    .map((item, i) =>
      item ? art(item, p.planned?.[i] ? 'proposal' : '') : `<span class="space">${i === p.items.indexOf('') ? icon('plus', 15) : ''}</span>`,
    )
    .join('')
  const description = [...picks.map(([, entry]) => entry.name), ...items.map((entry) => entry?.name)]
    .filter(Boolean)
    .join(', ')
  return `<div class="lane-player ${seat < 5 ? 'allies' : 'enemy'}" data-side="${Math.floor(seat / 5)}" data-lane="${lane}">
    <button class="lane-person" data-seat="${seat}" ${selected(m.active === seat)}
      aria-label="${esc(label)}" aria-description="${esc(details)}">
      <span class="lane-face" ${hero ? 'data-drag-face' : ''}>${hero ? art(hero) : icon('plus', 19)}${hero ? `<b>${p.level}</b>` : ''}</span>
      <span class="lane-copy"><strong>${esc(name)}</strong>
        <span class="lane-meta">${!seat && hero ? '<b>You</b>' : ''}${hero && !confirmed ? '<b class="guessed">?</b>' : ''}
          ${emblems}
          <span class="lane-role">${lane}</span>
        </span>
      </span>
    </button>
    <button class="lane-items" data-record="${seat}" aria-label="${count === 6 ? 'Edit' : 'Add'} items · ${esc(name)} · ${lane}" title="${esc(description || 'Add item')}">${inventory}</button>
  </div>`
}

export function scoreboard(db, m) {
  const left = laneSeats(m, 0, db)
  const right = laneSeats(m, 1, db)
  const suggested = [left, right].some((team) =>
    team.some(
      (seat, i) =>
        seat && m.players[seat].hero && (m.players[seat].suggestedLane || m.players[seat].role !== lanes[i]),
    ),
  )
  const heading = (side) => `<div class="lane-heading ${side ? 'enemy' : 'allies'}">
    <h2>${side ? 'Enemy' : 'Allies'}</h2>
    <button class="open-shop" data-team-shop="${side}" aria-label="Quick items · ${side ? 'Enemy team' : 'Your team'}">${icon('shop', 16)}Items</button>
  </div>`
  return `<section class="scoreboard" aria-label="Scoreboard">
    ${heading(0)}<button class="scan-trigger" data-scan aria-label="Scan scoreboard">${icon('camera',19)}Scan</button>${heading(1)}
    ${lanes
      .map(
        (lane, i) => `${participant(db, m, left[i], lane)}
      <div class="lane-label" data-lane="${lane}">${icon(lane, 22)}${lane}</div>
      ${participant(db, m, right[i], lane)}`,
      )
      .join('')}
  </section>
  ${m.players.some(p=>p.planned)?'<div class="planned-note">Dashed border · Proposed gear counts in fights</div>':''}
  <div class="lane-help"><span class="tip">Drag portraits to swap lanes. Tap an item row to shop. Drag items in the editor or shop to reorder.</span>${suggested ? ' <span class="tip">Fights use suggested lanes (<b>?</b>) too.</span> <button data-confirm-lanes>Confirm lanes</button>' : ''}</div>`
}
