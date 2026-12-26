import { choiceButton } from './choices.js'
import { esc } from './ui.js'

const teams = { none: 'None', us: 'Your team', them: 'Enemy team' }
const tiers = { 0: '0', 1: '1', 2: '2', 3: '3' }
const fields = ['us', 'them', 'primal', 'mini', 'prime', 'shaper']
const side = (seat) => (seat < 5 ? 'us' : 'them')

const seats = (team) => Array.from({ length: 5 }, (_, i) => (team === 'us' ? i : 5 + i))
function holds(o, key, seat) {
  return o?.[key] === side(seat) && !o[`${key}Lost`]?.includes(seat)
}

// Preserve old links without introducing a populated nested object.
// Use absolute scoreboard positions even when only some players join.
export function objectiveSettings(input) {
  if (!input) return
  const result = {}
  for (const team of ['us', 'them']) {
    if (Number.isInteger(input[team]) && input[team] >= 1 && input[team] <= 3) result[team] = input[team]
  }
  for (const key of ['prime', 'primal', 'shaper']) {
    if (input[key] === 'us' || input[key] === 'them') result[key] = input[key]
  }
  for (const key of ['prime', 'primal']) {
    const list = `${key}Lost`
    if (result[key] && Array.isArray(input[list])) {
      const lost = seats(result[key]).filter((i) => input[list].includes(i))
      if (lost.length) result[list] = lost
    }
  }
  if (result.primal) result[result.primal] ??= 1
  if (typeof input.mini === 'string' && /^p[0-9]$/.test(input.mini)) result.mini = input.mini
  if (Object.keys(result).length) return result
}

export function changeObjective(match, field) {
  const current = { ...match.fight.objectives }
  const id = field.dataset.objective
  const recipient = /^(prime|primal)-p([0-9])$/.exec(id)
  const name = fields.find((key) => key === id)
  if (recipient) {
    const key = `${recipient[1]}Lost`
    const seat = Number(recipient[2])
    const lost = new Set(current[key])
    if (field.checked) lost.delete(seat)
    else lost.add(seat)
    current[key] = [...lost]
  } else if (!name) return
  else if (name === 'us' || name === 'them') {
    current[name] = Number(field.value)
    if (current[name] === 0 && current.primal === name) delete current.primal
  } else current[name] = field.value
  const next = objectiveSettings(current)
  if (next) match.fight.objectives = next
  else delete match.fight.objectives
}

export function hasPrimal(objectives, seat) {
  return holds(objectives, 'primal', seat)
}

// Buff values are estimates for the usual 5v5 map. See data/objectives.md
// for sources, conflicting descriptions and the interpolation assumption.
export function applyObjectives(build, objectives, seat, minute = 0) {
  if (!objectives) return build
  const team = side(seat)
  const { total } = build
  const orb = holds(objectives, 'prime', seat)
  const mini = objectives.mini === `p${seat}`
  if (orb || mini) {
    const start = orb ? 20 : 7
    const ratio = Math.min(1, Math.max(0, (minute - start) / (36 - start)))
    total.physicalPower += 15 + ratio * 20
    total.magicalPower = (total.magicalPower ?? 0) + 20 + ratio * 40
    total.physicalArmor *= orb ? 1.2 : 1.05
    total.magicalArmor *= orb ? 1.2 : 1.05
  }
  if (objectives[team] === 3) {
    for (const stat of ['physicalPower', 'magicalPower', 'physicalArmor', 'magicalArmor']) {
      if (total[stat]) total[stat] *= 1.08
    }
  }
  return build
}

export function objectivePanel(db, match) {
  const values = match.fight.objectives ?? {}
  const holders = { none: 'None' }
  for (const [seat, player] of match.players.entries()) {
    const slot = seat === 0 ? 'You' : seat < 5 ? `Ally ${seat}` : `Enemy ${seat - 4}`
    const hero = db.heroes.get(player.hero)
    holders[`p${seat}`] = hero ? `${slot} · ${hero.name}` : slot
  }

  function field(key, label, options = teams) {
    const current = values[key] ?? (options === tiers ? 0 : 'none')
    return `<div class="objective-field"><span>${label}</span>
      ${choiceButton(label, `data-objective="${key}"`, options, current)}
    </div>`
  }
  function recipients(key, name) {
    if (!values[key]) return ''
    return `<fieldset class="buff-holders"><legend>${name} holders</legend>
      ${seats(values[key])
        .map(
          (i) =>
            `<label><input type="checkbox" data-objective="${key}-p${i}" ${holds(values, key, i) ? 'checked' : ''}>${esc(holders[`p${i}`])}</label>`,
        )
        .join('')}
    </fieldset>`
  }

  return `<details class="rules objectives">
    <summary>Team objectives</summary>
    <p>Count Primal kills toward Fangtooth. Tier 1 extends jungle buffs. Tier 2 boosts movement outside combat. Tier 3 adds 8% to both powers and armors.</p>
    <div class="objective-grid">
      ${field('us', 'Your Fangtooth tier', tiers)}
      ${field('them', 'Enemy Fangtooth tier', tiers)}
    </div>
    <p>Select buffs active for the whole fight. Give Mini Prime to the player who picked it up.</p>
    <div class="objective-grid">
      ${field('primal', 'Primal Fangtooth')}
      ${field('mini', 'Mini Prime holder', holders)}
      ${field('prime', 'Orb Prime')}
      ${field('shaper', 'Shaper')}
    </div>
    ${values.prime || values.primal ? '<p>Uncheck heroes who lost or missed a buff.</p>' : ''}
    ${recipients('prime', 'Orb Prime')}
    ${recipients('primal', 'Primal Fangtooth')}
    ${values.primal ? '<p>Primal applies a 4s true damage burn. Its strength uses the attacking hero’s level as an estimate.</p>' : ''}
    ${values.mini || values.prime ? '<p>Prime power scales with match minute in this estimate. Mini Prime adds 5% armor and Orb Prime uses a community estimate of 20%. Orb takes priority if both apply.</p>' : ''}
    ${values.shaper ? '<p>Shaper sends a Seedling down each lane. The simulator records the push and excludes minion combat.</p>' : ''}
    <a href="https://github.com/nerdalytics/pred-matchup/blob/main/data/objectives.md" target="_blank" rel="noopener">Objective sources and estimates ↗</a>
  </details>`
}
