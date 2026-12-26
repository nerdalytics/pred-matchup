import { suggestHeroes } from './advice.js'
import { art, esc, selected, title } from './ui.js'

// Count locks, never seats. Pick positions can be swapped, skipped in the
// tracker or entered late. There is no ordering constraint on edits.
const groups = [1, 2, 2, 2, 2, 1]
const turns = groups.flatMap((size, i) => Array(size).fill(i))

function rankedOrder(m) {
  const first = m.firstPick
  const sides = first === 'us' ? ['Us', 'Them'] : first === 'them' ? ['Them', 'Us'] : ['Dawn', 'Dusk']
  const bans = m.bans.filter(Boolean).length
  const locked = m.players.filter((p) => p.hero).length
  const ours = m.players.slice(0, 5).filter((p) => p.hero).length
  const expected = turns.slice(0, locked).filter((i) => sides[i % 2] === 'Us').length
  const next = first && ours === expected ? turns[locked] : undefined
  let hint = 'Select the first side to track turns.'
  if (locked === 10) hint = 'All heroes picked.'
  else if (!locked && bans < 4) hint = 'Alternate bans, two per team.'
  else if (first) {
    hint =
      next == null
        ? 'Check for missing picks.'
        : sides[next % 2] === 'Us'
          ? 'Your team picks next.'
          : 'Enemy team picks next.'
  }
  return `<section class="pick-order" aria-label="Ranked draft order">
    <div role="group" aria-label="First pick">
      <button data-first-pick="us" ${selected(first === 'us')}>We pick first</button>
      <button data-first-pick="them" ${selected(first === 'them')}>They pick first</button>
    </div>
    <ol aria-label="Picks per turn">${groups
      .map((count, i) => {
        const side = sides[i % 2]
        return `<li data-side="${side}" ${next === i && (locked || bans === 4) ? 'aria-current="step"' : ''}>${side} <b>${count}</b></li>`
      })
      .join('')}</ol>
    <p class="reason">${bans}/4 bans · ${locked}/10 picks · ${hint}</p>
  </section>`
}

// Tactical suggestions, not empirical win rates. One response per opponent
// counts toward a candidate. Ability names are checked against the catalogue.
export const plays = [
  // Hero, ability, threat tags or exact #hero IDs, priority, action.
  ['steel', 'Force Shield', '#twinblast #legion', 4, 'Block basic shots from @ with a wall.'],
  ['yin', 'Backlash', '#twinblast #legion', 4, 'Reflect basic shots from @.'],
  ['drongo', 'Gag Grenade', '#faith', 4, 'Silence @ before Kindred Light.'],
  ['murdock', 'Buckshot', '#gideon', 4, 'Push @ away before Black Hole.'],
  ['lt-belica', 'Neural Disruptor', '#gideon', 4, 'Silence @ before Black Hole.'],
  ['murdock', 'Buckshot', 'dive engage', 3, 'Knock @ away after they commit.'],
  ['murdock', 'Buckshot', 'tank', 3, 'Shred physical armor when @ gets close.'],
  ['drongo', 'Gag Grenade', 'dive mobile allyHeal', 3, 'Silence @ before their next cast.'],
  ['drongo', 'Shrapnel Cannon', 'tank engage', 2, 'Create space and cut through armor against @.'],
  ['kira', 'Shadow Glide', 'poke burst cc', 2, 'Save your dash to evade the opener from @.'],
  ['grim-exe', 'Energy Shield', 'cc burst poke', 2, 'Block a key ability from @.'],
  ['eden', 'Sidewind/Talon Drive', 'poke scaling', 2, 'Dash into range when @ overextends.'],
  ['legion', 'Rally Point', 'dive engage', 3, 'Repel @ before they reach your back line.'],
  ['revenant', 'Reckoning', 'allyHeal', 2, 'Isolate @ from the ally they protect.'],
  ['wraith', 'Back It Up!', 'mobile dive', 2, 'Send @ back after an escape.'],
  ['dekker', 'Stasis Bomb', 'dive engage attacks', 3, 'Stun @ to give your team room to retreat.'],
  ['dekker', 'Containment Fence', 'tank', 2, 'Separate @ from the rest of the fight.'],
  ['phase', 'Psychic Flare', 'attacks crit', 3, 'Blind @ near your linked ally.'],
  ['phase', 'Telekinetic Link', 'engage dive cc', 3, 'Pull your ally away from @.'],
  ['muriel', 'Alacrity', 'burst poke', 2, 'Shield a teammate before @ lands a hit.'],
  ['faith', 'Kindred Light', 'poke', 3, 'Heal an ally between attacks from @.'],
  ['narbash', 'Thunk', 'dive mobile', 2, 'Save the knockback for the approach from @.'],
  ['riktor', 'Shock Therapy', 'shield', 4, 'Break shields on @ and silence follow-up casts.'],
  ['riktor', 'Riplash', 'poke allyHeal scaling', 3, 'Pull @ out of position for your team.'],
  ['steel', 'Shield Bash', 'mobile attacks', 2, 'Stun @ before they can reposition.'],
  ['steel', 'Bull Rush', 'engage dive', 2, 'Push @ away from vulnerable allies.'],
  ['lt-belica', 'Neural Disruptor', 'allyHeal burst mobile', 3, 'Silence @ before a key cast.'],
  ['lt-belica', 'Seismic Assault', 'dive engage', 3, 'Hold the knock-up until @ gets close.'],
  ['gadget', 'Security Gate', 'dive engage mobile', 3, 'Root @ on the way in and help allies retreat.'],
  ['gadget', 'Tesla Dome', 'tank', 3, 'Lower magical armor while @ stays in the storm.'],
  ['argus', 'Dread Nova', 'engage dive attacks', 2, 'Stun @ to interrupt their attack window.'],
  ['howitzer', 'Land Mine', 'dive engage', 2, 'Keep the mine ready to separate yourself from @.'],
  ['valmont', 'Arterial Grip', 'mobile attacks', 3, 'Ground @ and steal attack speed.'],
  ['countess', 'Shadow Slip', 'poke scaling allyHeal', 3, 'Reach @ and recast to disengage.'],
  ['countess', 'Feast', 'mobile', 3, 'Suppress @ before an escape.'],
  ['gideon', 'Torn Space', 'cc engage', 2, 'Reposition before @ closes the gap.'],
  ['aurora', 'Hoarfrost', 'dive engage mobile', 3, 'Place the root ring across the approach from @.'],
  ['aurora', 'Cryoseism', 'attacks scaling', 2, 'Freeze @ before they can sustain their attacks.'],
  ['kwang', 'Judgement of the Heavens', 'mobile dive', 3, 'Tether @ before they leave the fight.'],
  ['feng-mao', 'Safeguard', 'burst poke cc', 3, 'Shield the opening ability from @.'],
  ['terra', 'Unstoppable Force', 'cc', 3, 'Save the cleanse for debuffs from @.'],
  ['greystone', 'Make Way', 'tank', 3, 'Shred physical armor while fighting near @.'],
  ['khaimera', 'Ambush', 'poke scaling', 3, 'Jump on @ after a key cast.'],
  ['khaimera', 'Invigorate', 'cc', 2, 'Cleanse debuffs from @ and keep attacking.'],
  ['grux', "Warlord's Challenge", 'attacks crit', 2, 'Stun @ at close range and steal physical power.'],
  ['grux', "Smash 'n Grab", 'poke scaling', 2, 'Pull @ into melee range.'],
  ['sevarog', 'Colossal Blow', 'engage dive', 3, 'Launch @ away from your back line.'],
  ['shinbi', 'Circle Rhythm', 'burst', 2, 'Time the shield for the burst from @.'],
  ['zarus', 'Coliseum', 'allyHeal mobile', 3, 'Trap @ away from the rest of the team.'],
]

function roleWeight(ours, theirs) {
  if (ours === theirs) return 2
  const duo = ['Carry', 'Support']
  return duo.includes(ours) && duo.includes(theirs) ? 1.5 : 1
}

export function counterPicks(db, m) {
  if (m.players[0].hero) return []
  const foes = m.players
    .slice(5)
    .filter((p) => p.hero)
    .map((p) => ({
      hero: db.heroes.get(p.hero),
      role: p.role,
      weight: roleWeight(m.role, p.role),
    }))
  if (!foes.length) return []

  // Preserve the usual role recommendations as the tiebreaker. This also
  // excludes bans, allies, illegal mirrors and off-role recommendations.
  const cards = []
  for (const { entry } of suggestHeroes(db, m)) {
    const answers = plays.filter(([id]) => entry.id === id)
    const matches = []
    for (const { hero, role, weight } of foes) {
      if (hero.id === entry.id) continue
      let best
      for (const [, ability, tags, priority, action] of answers) {
        if (!tags.split(' ').some((tag) => tag === `#${hero.id}` || hero.tags.includes(tag))) continue
        if (!best || priority * weight > best.score) {
          best = {
            name: hero.name,
            role,
            ability,
            reason: action.replace('@', role ? `${hero.name} (${role})` : hero.name),
            score: priority * weight,
          }
        }
      }
      if (best) matches.push(best)
    }
    if (!matches.length) continue
    matches.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'en'))
    cards.push({ entry, matches, score: matches.reduce((n, r) => n + r.score, 0) })
  }
  return cards.sort((a, b) => b.score - a.score).slice(0, 3)
}

export function draftCounters(db, m) {
  const order = m.mode === 'Ranked' ? rankedOrder(m) : ''
  const cards = counterPicks(db, m)
  if (!cards.length) return order
  const known = m.players.slice(5).some((p) => p.hero && p.role)
  return (
    order +
    `<section class="suggest counter-picks">
    <div class="row">${title('spark', `${m.role} counters`)}</div>
    <p class="note">${known ? 'Known roles help prioritize direct opponents.' : 'These picks answer enemy abilities across roles.'}</p>
    <div class="items">${cards
      .map(({ entry, matches }) => {
        const [best, ...others] = matches
        const extra = others.length
          ? `<span class="reason">Also covers ${others.map((o) => esc(o.name)).join(', ')}</span>`
          : ''
        return `<button class="item-card" data-pick="${entry.id}" aria-label="Counter with ${esc(entry.name)}"
          aria-description="${esc(best.ability)}. ${esc(best.reason)}">
        ${art(entry)}<span class="item-text"><strong>${esc(entry.name)}</strong>
        <span class="reason"><b>${esc(best.ability)}</b> · ${esc(best.reason)}</span>
        ${extra}</span>
      </button>`
      })
      .join('')}</div>
  </section>`
  )
}
