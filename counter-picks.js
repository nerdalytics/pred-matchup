import { suggestHeroes } from './advice.js'
import { draftTurn } from './ranked.js'
import { currentForm, rateBadge, rateLabel, rateSource } from './ranked-form.js'
import { icon } from './icons.js'
import { art, control, esc, title } from './ui.js'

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
  return responses(db, m, suggestHeroes(db, m))
}

function responses(db, m, suggestions) {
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

  // Role recommendations (including current ranked form) break ties. This also
  // excludes bans, allies, illegal mirrors and off-role recommendations.
  const cards = []
  for (const { entry } of suggestions) {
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

function counterReason(matches) {
  const [best, ...others] = matches
  const extra = others.length
    ? `<span class="reason">Also covers ${others.map((o) => esc(o.name)).join(', ')}</span>`
    : ''
  return `<span class="reason"><b>${esc(best.ability)}</b> · ${esc(best.reason)}</span>${extra}`
}

// During a ranked draft, keep the specific counters and broader role picks
// together so the same hero never takes up two spaces on the shortlist.
export function rankedSuggestions(db, m) {
  if (m.mode !== 'Ranked' || m.players[0].hero) return []
  const suggestions = suggestHeroes(db, m)
  const cards = responses(db, m, suggestions)
  const rest = suggestions.filter((s) => !cards.some((c) => c.entry.id === s.entry.id))
  return [...cards, ...rest].slice(0, 5)
}

export function heroPicks(db, m) {
  if (m.players[0].hero) return ''
  const ranked = m.mode === 'Ranked'
  const form = currentForm(db, m)
  const picks = ranked ? rankedSuggestions(db, m) : suggestHeroes(db, m).slice(0, 5)
  const { overall, laterEnemies } = draftTurn(m)
  const heading = !ranked ? 'Suggested picks' : overall ? `${m.role} · Pick #${overall}` : `${m.role} picks`
  const note = picks[0]?.matches
    ? 'Counters first, then team fit.'
    : laterEnemies
      ? 'Control and defense help against later picks.'
      : ''
  return `<section class="suggest ${ranked ? 'ranked-picks' : ''}">
    <div class="row">${title('spark', heading)}${control('All heroes', 'heroes')}</div>
    ${note ? `<p class="note">${note}</p>` : ''}
    ${rateSource(form)}
    <div class="picks">${picks
      .map(({ entry, matches, reason }) => {
        const text = matches ? `${matches[0].ability}. ${matches[0].reason}` : reason
        const rate = rateLabel(form, entry.id)
        return `<button class="hero-card" data-pick="${entry.id}" aria-label="${matches ? 'Counter with' : 'Pick'} ${esc(entry.name)}" aria-description="${esc(text)}${rate ? ` Adjusted win rate ${rate}.` : ''}">
        <span class="cover">${art(entry)}${rateBadge(form, entry.id)}<span class="hero-name">${esc(entry.name)}${icon('plus', 15)}</span></span>
        ${matches ? counterReason(matches) : `<span class="reason">${esc(reason)}</span>`}
      </button>`
      })
      .join('')}</div>
    ${picks.length ? '' : '<p>No eligible picks for this role. Browse all heroes or change your role.</p>'}
  </section>`
}

export function draftCounters(db, m) {
  if (m.players[0].hero) return ''
  if (m.mode === 'Ranked') return heroPicks(db, m)
  const cards = counterPicks(db, m)
  if (!cards.length) return ''
  const known = m.players.slice(5).some((p) => p.hero && p.role)
  return `<section class="suggest counter-picks">
    <div class="row">${title('spark', `${m.role} counters`)}</div>
    <p class="note">${known ? 'Known roles help prioritize direct opponents.' : 'These picks answer enemy abilities across roles.'}</p>
    <div class="items">${cards
      .map(({ entry, matches }) => {
        const [best] = matches
        return `<button class="item-card" data-pick="${entry.id}" aria-label="Counter with ${esc(entry.name)}"
          aria-description="${esc(best.ability)}. ${esc(best.reason)}">
        ${art(entry)}<span class="item-text"><strong>${esc(entry.name)}</strong>
        ${counterReason(matches)}</span>
      </button>`
      })
      .join('')}</div>
  </section>`
}
