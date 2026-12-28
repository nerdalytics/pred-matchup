import { art, esc } from './ui.js'

const average = (n) => (n > 0 && n < 0.05 ? '<0.1' : String(Number(n.toFixed(1))))

// The selected fight and every finalist in the planner expose the same
// measurements. A timer reduction is not a claim that an extra cast landed.
export function gearReport(db, hero, gear, teamFight = false) {
  if (!hero || !gear) return ''
  const rows = []
  const skills = db.abilities[hero]
  const line = (entry, name, value, kind = 'ability') =>
    rows.push(`<div>${art(entry, kind)}<span>${esc(name)}</span><b>${esc(value)}</b></div>`)
  if (gear.hits) {
    line(skills.basic, 'Basic crits / hits', `${average(gear.crits)} / ${average(gear.hits)}`)
    if (gear.bonus) line(db.items.get('imperator'), 'Imperator · raw basic damage', `+${average(gear.bonus)}`, 'item')
  }
  for (const slot of ['primary', 'secondary', 'alternative', 'ultimate']) {
    const saved = gear.refunds[slot]
    if (!saved) continue
    const casts = average(gear.casts[slot] ?? 0)
    line(skills[slot], skills[slot].name, `${average(saved)}s · ${casts} ${casts === '1' ? 'cast' : 'casts'}`)
  }
  const timed = Object.keys(gear.refunds).length > 0
  return `<details class="gear-results"><summary>${teamFight ? '5v5 · ' : ''}${timed && gear.hits ? 'Crits & cooldowns' : timed ? 'Item cooldown refunds' : 'Basic crits'}</summary>
    <small>Average per fight</small>${rows.join('')}
    ${timed ? '<p class="tip">Seconds removed from each timer by items, alongside total casts. A shorter wait may still end without another cast.</p>' : ''}
    ${gear.bonus ? '<p class="tip">Imperator shows the extra damage from Precision before armor, excluding abilities and on-hit effects.</p>' : ''}
  </details>`
}
