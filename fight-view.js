import { lineup, matchupNames, sidesOf, targetLines, fighterReport } from './lineup-view.js'
import { objectivePanel } from './objectives.js'
import { choiceButton } from './choices.js'
import { icon } from './icons.js'
import { esc } from './ui.js'
import { assumedLevel } from './fight-profile.js'
import { choices } from './loadout.js'
import { timedChoice, combatItems } from './combat-effects.js'
import { combatCrests } from './crest-combat.js'

function slider(label, key, value, min, max, unit, side = '') {
  return `<label class="sim-slider"><span>${label} <output>${value}${unit}</output></span>
    <input type="range" id="fight-${key}${side}" min="${min}" max="${max}" value="${value}" data-unit="${unit}" data-fight="${key}" data-side="${side}"></label>`
}

function tactics(settings, side) {
  const name = side ? 'Enemy team' : 'Your team'
  return `<div class="tactics">
    <strong>${name}</strong>
    ${slider('Hit chance', 'aim', settings.aim, 40, 100, '%', side)}
    ${choiceButton(
      `${name} Blink`,
      `data-fight="blink" data-side="${side}"`,
      {
        auto: 'Blink by range',
        engage: 'Blink to engage',
        escape: 'Blink to escape',
        off: 'Blink unavailable',
      },
      settings.blink,
    )}
    <label><input type="checkbox" data-side="${side}" data-fight="jumps" ${settings.jumps ? 'checked' : ''}> Evasive jumps</label>
  </div>`
}

export function fightPanel(db, m) {
  const f = m.fight
  const known = m.players.filter((p) => p.hero).length
  return `<details class="fight" ${f.expanded ? 'open' : ''}>
    <summary>
      <span class="fight-title">${icon('In game', 17)} 5v5 fight estimate <b data-duration>${f.seconds}s</b>${icon('down', 16)}</span>
      <span data-team-odds aria-live="polite">Calculating…</span>
      <span class="sample-note" data-completeness>${known}/10 heroes entered</span>
    </summary>
    <div class="fight-body">
      ${slider('Fight duration', 'seconds', f.seconds, 5, 60, 's')}
      ${lineup(db, m)}
      <div data-fight-summary></div>
      <div class="fight-setting"><small>Fight conditions</small>
        <label><input type="checkbox" data-fight="peak" ${f.peak ? 'checked' : ''}> Compare everyone at level 18</label>
        ${choiceButton('Terrain', 'data-fight="terrain"', { open: 'Open ground', cliffs: 'Cliff cover', pads: 'Cliff jump pads' }, f.terrain)}
      </div>
      <div class="tactic-sides">${f.sides.map(tactics).join('')}</div>
      ${objectivePanel(db, m)}
      ${slider('Match minute · Vesh & Prime', 'minute', f.minute, 0, 60, ' min')}
      <details class="rules"><summary>How to read the estimates</summary>
        <p>Each percentage is a share of simulated fight points. A sweep shows the count, such as 120/120. At the time limit, the side with more survivors wins. If both sides have the same number left, we compare their remaining health as a fraction of maximum. Ties split the point. The simulation cannot predict who will destroy the enemy core.</p>
        <p>All ten start together in the 5v5. Half the trials favor nearby, wounded opponents. In the other half, attackers pick individual targets for the first three seconds. The selected fight uses your lineup, arrival times, targets and playstyles. Your orders take priority.</p>
        <p>Drag between heroes to give an order. Both join the selected fight. Solid gold marks a preferred opponent. Dashed blue and red show who each fighter attacked most. Green shows preferred teammates with a solid line and healing or shielding delivered with a dashed line. Tap a solid line to clear it. Use the center gap to scroll.</p>
        <p>Open slots sample available heroes by role. Missing equipment stays empty. Unset ranks follow a sample leveling order. Aim applies to basic attacks and damaging casts. Jumps lower incoming basic hit chance by 10 points.</p>
        <p>Fighters start at varying distances on a flat map. Automatic Blink closes distance for melee and saves ranged heroes below 30% health. Cliff cover breaks contact once for 1.25s. Jump pads give one retreat below 40% health. Ranged attacks can still connect during the lift.</p>
        <p>Some passives, multi-hit abilities, movement, crowd control and item effects are incomplete. Eden stays in the selected stance. Wukong stays in Body stance. Estimates exclude player skill, lane pressure and real terrain.</p>
        <div data-fight-gaps></div>
        <a href="https://github.com/nerdalytics/pred-matchup/blob/main/data/combat.md" target="_blank" rel="noopener">Model, sources and limitations ↗</a>
      </details>
    </div>
  </details>`
}

function odds(left, right, result, trials, preview = false) {
  const win = result?.win ?? 50
  const sweep = result && (result.points === 0 || result.points === trials)
  // Count unanimous results directly. A rounded percentage can hide a tie.
  const score = (pct) => {
    if (sweep) return `${pct ? trials : 0}/${trials}`
    if (pct === 0) return '&lt;1%'
    if (pct === 100) return '&gt;99%'
    return `${pct}%`
  }
  const values = `<span class="sim-values${preview ? ' sim-pair' : ''}"><span>${esc(left)} <b>${score(win)}</b></span>${preview ? '<em>1v1</em>' : ''}<span><b>${score(100 - win)}</b> ${esc(right)}</span></span>`
  if (preview) return values
  const width = result ? (result.points / trials) * 100 : 50
  return `${values}<span class="sim-track"><span style="width:${width}%"></span></span>`
}

function report(title, result) {
  const row = (stat, name) =>
    `<div><b>${Number(result.ours[stat].toFixed(1))}</b>${name}<b>${Number(result.theirs[stat].toFixed(1))}</b></div>`
  const metrics = {
    disabled: 'Held (total s)',
    longestCC: 'Longest hold (s)',
    interrupted: 'Root / silence (s)',
    arrivals: 'Late arrivals',
    pads: 'Jump pads',
    damage: 'Damage to HP',
    healing: 'HP restored',
    shots: 'Basic hits',
    casts: 'Ability casts',
    activations: 'Crest uses',
    blinks: 'Blinks',
    procs: 'Vermis triggers',
    resets: 'Cooldown resets',
    refunds: 'Mechadrive refunds',
  }
  const openings = result.openings
  const points = (name, data) =>
    `<div><b>${data.points}/${data.trials}</b>${name}<b>${data.trials - data.points}/${data.trials}</b></div>`
  return `<section class="means"><h3>${title}</h3>
    ${openings ? points('Nearby targets', openings.nearby) + points('Split targets', openings.split) : ''}
    ${Object.entries(metrics)
      .filter(([k]) => result.ours[k] || result.theirs[k])
      .map(([k, v]) => row(k, v))
      .join('')}
    <p>${result.eliminated}% ended in elimination.</p></section>`
}

function limitations(db, p) {
  const { deity, minors, augment } = choices(db, p)
  const gaps = []
  if (['adele', 'shinbi'].includes(p.hero)) gaps.push('Disputed basic attack range')
  if (['steel', 'twinblast'].includes(p.hero)) gaps.push('Estimated basic damage growth')
  if (p.hero === 'eden') gaps.push('Estimated Heat generation')
  if (p.hero === 'wukong') gaps.push('Body stance only · no clones')
  if (p.hero === 'murdock') gaps.push('Buckshot knockback and extra trap charges')
  if (p.hero === 'grim-exe') gaps.push('Displacement and GTFO interception')
  if (p.hero === 'skylar') gaps.push('Estimated missile timing during Hypercharge')
  if (p.hero === 'phase') gaps.push('Pulling a linked ally to safety')
  if (deity && !timedChoice(p.eternal) && !deity.rules?.length) gaps.push(db.eternals.get(p.eternal).name)
  for (const entry of [...minors, augment])
    if (entry && !timedChoice(entry.id) && !entry.rules?.length) gaps.push(entry.name)
  if (p.crest && !combatCrests.has(p.crest)) gaps.push(db.items.get(p.crest).name)
  for (const id of p.items)
    if (id && db.modifiers[id]?.length && !combatItems.has(id) && !db.modifiers[id].every((e) => e.stat))
      gaps.push(db.items.get(id).name)
  if (p.hero === 'eden' && p.minors.includes('mechadrive')) gaps.push('Mechadrive · fixed stance')
  return gaps.length
    ? `<p>${esc(db.heroes.get(p.hero)?.name ?? 'Unknown hero')} · ${esc(gaps.join(', '))}</p>`
    : ''
}

export function hasDuel(m) {
  return sidesOf(m).every((side) => side.length === 1 && m.players[side[0]].hero)
}

export function fightResults(db, m, result) {
  const picked = m.players.filter((p) => p.hero).length
  const names = matchupNames(db, m)
  const baseline = !result
  const duel = result && hasDuel(m)
  const note = baseline
    ? 'Even starting point · No fight data yet'
    : `${picked}/10 heroes · ${result.trials} simulations · Fight only`
  const missing = m.players.map((p) => limitations(db, p)).join('')
  const gaps = missing ? `<strong>Unmodeled or partial effects</strong>${missing}` : ''
  return {
    lines: targetLines(result?.duel.fighters),
    players: fighterReport(db, m, result?.duel.fighters),
    team:
      odds('Your team', 'Enemy team', result?.team, result?.trials) +
      (duel ? odds(...names, result.duel, result.trials, true) : ''),
    duel: odds(...names, result?.duel, result?.trials),
    note,
    gaps,
    summary: baseline
      ? '<p>Pick a hero, select fighters or adjust fight conditions to start simulating.</p>'
      : `<p>${picked < 10 ? `${10 - picked} open ${picked === 9 ? 'slot' : 'slots'} sampled for 5v5, normally at level ${assumedLevel(m)}. ` : ''}${m.fight.peak ? 'Level 18 comparison. ' : ''}Empty equipment slots add no stats. Results include leads at the time limit.</p>
      <details class="rules"><summary>Average combat results</summary>
        <div class="tactic-sides">${report('Full 5v5', result.team)}${report('Selected fight', result.duel)}</div>
      </details>`,
  }
}
