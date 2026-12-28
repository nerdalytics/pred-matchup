import { combatMatch } from './lanes.js'
import { profileFits } from './profile-fit.js'
import { goalLabels } from './item-goals.js'
import { esc } from './ui.js'

const labels = { good: 'Good fit', neutral: 'Neutral', poor: 'Poor fit' }

// Give the planner, shop and suggestions the same inputs. A draft choice
// that exists only in a proposed build should not recommend itself.
export function profileGuide(db, { match, seat }) {
  const p = match.players[seat]
  const hero = db.heroes.get(p?.hero)
  if (!hero) return
  const assigned = seat === 0 ? match.role : combatMatch(db, match).players[seat].role
  const role = assigned || hero.roles[0]
  const input = p.planned?.augment ? { ...p, augment: '' } : p
  const fits = profileFits(db, input, role)
  if (!Object.keys(fits).length) return
  const ratings = {}
  for (const [id, { fit, reason }] of Object.entries(fits)) {
    ratings[id] = { fit, reason, label: labels[fit] }
  }
  return { subject: `${hero.name} · ${role}`, ratings }
}

export function profileHint(guide, goal) {
  if (!guide) return ''
  const selected = guide.ratings[goal]
  let text
  if (selected) {
    text = `<b data-fit="${selected.fit}">${selected.label}</b> ${esc(selected.reason)}`
  } else {
    const best = Object.keys(guide.ratings).filter((key) => guide.ratings[key].fit === 'good')
    if (!best.length) return ''
    text = `<b data-fit="good">${best.length > 1 ? 'Good fits' : 'Good fit'}</b> ${best.map((id) => esc(goalLabels[id])).join(' · ')}`
  }
  return `<p class="profile-hint">${text}</p>`
}
