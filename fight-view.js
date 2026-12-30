import { lineup, matchupNames, sidesOf, targetLines, fighterReport } from './lineup-view.js'
import { objectivePanel } from './objectives-view.js'
import { combatMatch, scoreboardMatch } from './lanes.js'
import { choiceButton } from './choices.js'
import { icon } from './icons.js'
import { art, esc } from './ui.js'
import { assumedLevel } from './fight-profile.js'
import { choices } from './loadout.js'
import { choiceCoverage, coverageLabels, heroGaps, questionLinks } from './coverage-view.js'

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
    <label><input type="checkbox" data-side="${side}" data-fight="kite" aria-label="${name} · Kite at range" ${settings.kite !== false ? 'checked' : ''}> Kite at range</label>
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
      <span class="sample-note" data-completeness aria-live="polite">${known}/10 heroes entered</span>
    </summary>
    <div class="fight-body">
      ${slider('Fight duration', 'seconds', f.seconds, 5, 60, 's')}
      ${lineup(db, m)}
      <details class="rules" data-fight-gaps>
        <summary>Simulation gaps · 5v5</summary>
        <p>These notes cover both teams. The selected fight uses only the fighters you include. Missing effects can change the result.</p>
        <button class="secondary" data-do="coverage">Search all simulation coverage</button>
        ${m.players.map((p, i) => limitations(db, p, i)).join('')}
      </details>
      <div data-fight-summary></div>
      <div class="fight-setting"><small>Fight conditions</small>
        <label><input type="checkbox" data-fight="peak" ${f.peak ? 'checked' : ''}> Compare everyone at level 18</label>
        ${choiceButton('Terrain', 'data-fight="terrain"', { open: 'Open ground', jungle: 'Jungle', cliffs: 'Cliff cover', pads: 'Cliff jump pads', 'ally-tower': 'Our outer tower', 'enemy-tower': 'Enemy outer tower' }, f.terrain)}
      </div>
      <div class="tactic-sides">${f.sides.map(tactics).join('')}</div>
      <p class="reason">Kiting lets ranged heroes back away while keeping their target in reach. Basic attacks slow movement on both teams, even with kiting off.</p>
      ${objectivePanel(db, m)}
      ${slider('Match minute · Bosses & towers', 'minute', f.minute, 0, 60, ' min')}
      <details class="rules"><summary>How to read the estimates</summary>
        <p>Each percentage is a share of simulated fight points. A sweep shows the count, such as 120/120. At the time limit, the side with more survivors wins. If both sides have the same number left, we compare their remaining health as a fraction of maximum. Ties split the point. The simulation cannot predict who will destroy the enemy core.</p>
        <p>All ten start together in the 5v5. Half the trials favor nearby, wounded opponents. In the other half, attackers pick individual targets for the first three seconds. The selected fight uses your lineup, arrival times, targets and playstyles. Your orders take priority.</p>
        <p>Drag between heroes to give an order. Both join the selected fight. Solid gold marks a preferred opponent. Dashed blue and red show who each fighter attacked most. Solid green marks a preferred teammate. Dashed green shows healing, shields, barriers, rescues or revivals delivered in at least one fight. Court of Roses protects the nearest eligible ally automatically. Tap a solid line to clear it. Use the center gap to scroll.</p>
        <p>Low confidence means at least one hero was sampled by role. An empty equipment slot adds no stats. Manual ranks take priority over the Pred.gg leveling order shown under Heroes. Outside Jungle, heroes start with two Refillable charges unless you change them. Aim applies to basic attacks and damaging casts. Jumps lower incoming basic hit chance by 10 points.</p>
        <p>Ranged heroes who kite aim for 90% of attack range. They hold position against a longer-ranged shooter or during a combo setup unless a melee enemy gets closer. Each basic attack attempt slows ranged movement by 35% and melee movement by 30%. The model estimates 0.9s per attempt. Eden’s ranged penalty falls from 0.8s to 0.4s by level. Bandit’s Toll reduces the penalty.</p>
        <p>Fighters start at varying distances on a flat map. Choose Jungle to use the jungle bonus from Spirit of Amir. Automatic Blink closes distance for melee and saves ranged heroes below 30% health. Cliff cover breaks contact once for 1.25s. Jump pads give one retreat below 40% health. Ranged attacks can still connect during the lift.</p>
        <p>Some passives, multi-hit abilities, movement, crowd control and item effects are incomplete. Eden and Wukong can switch stances in Auto. Tower terrain adds one outer tower with estimated range and timing. Its damage scales with match minute. Estimates exclude minion waves, player skill and real terrain.</p>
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
    towerShots: 'Tower hits taken',
    towerDamage: 'HP lost to tower',
    replicaShots: 'Shots at decoy',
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

function limitations(db, p, seat) {
  const who = seat === 0 ? 'You' : seat < 5 ? `Ally ${seat}` : `Enemy ${seat - 4}`
  const hero = db.heroes.get(p.hero)
  const { minors, augment } = choices(db, p)
  const entries = [
    ['hero', hero],
    ['eternal', db.eternals.get(p.eternal)],
    ...minors.map((entry) => ['minor', entry]),
    ['augment', augment],
    ['crest', db.items.get(p.crest)],
    ...[...new Set(p.items)].map((id) => ['item', db.items.get(id)]),
  ].filter(([, entry]) => entry)
  if (!entries.length) return ''
  const rows = entries.map(([type, entry]) => {
    const { status, note, sourceGap } = choiceCoverage(type, entry, p.hero)
    return `<p class="fight-entry">${art(entry, type)}<span><b>${esc(entry.name)}</b> · <strong data-scope="${status}">${coverageLabels[status]}</strong>${sourceGap ? ' · Source gap' : ''}<br>${esc(note)}${questionLinks(type,entry.id)}</span></p>`
  })
  const gaps = heroGaps(db, p.hero).map((gap) => `<p>${esc(gap)}</p>`)
  return `<details class="rules"><summary>${who} · ${esc(hero?.name ?? 'Sampled hero')}</summary>
    ${rows.join('')}${gaps.join('')}
  </details>`
}

export function hasDuel(m) {
  return sidesOf(m).every((side) => side.length === 1 && m.players[side[0]].hero)
}

export function fightResults(db, input, result) {
  const m = scoreboardMatch(db, input)
  const sampled = m.players.filter((p) => !p.hero).length
  const allies = m.players.slice(0, 5).filter((p) => !p.hero).length
  const enemies = sampled - allies
  const selected = sidesOf(m).flat()
  const missing = selected.filter((i) => !m.players[i].hero).length
  const names = matchupNames(db, m)
  const baseline = !result
  const duel = result && hasDuel(m)
  const note = baseline
    ? 'Even starting point · No fight data yet'
    : sampled
      ? `Low confidence · ${sampled} ${sampled === 1 ? 'hero' : 'heroes'} sampled`
      : `10 heroes entered · ${result.trials} simulated fights`
  return {
    lines: targetLines(result?.duel.fighters, m.laneOrder),
    players: fighterReport(db, combatMatch(db, m), result?.duel.fighters),
    team:
      odds('Your team', 'Enemy team', result?.team, result?.trials) +
      (duel ? odds(...names, result.duel, result.trials, true) : ''),
    duel:
      odds(...names, result?.duel, result?.trials) +
      (result && missing
        ? `<span class="sample-note low-confidence">Low confidence · ${missing} of ${selected.length} sampled</span>`
        : ''),
    note,
    lowConfidence: !baseline && !!sampled,
    summary: baseline
      ? '<p>Pick a hero, select fighters or adjust fight conditions to start simulating.</p>'
      : `<p>${sampled ? `Each of the ${result.trials} simulated 5v5 fights draws ${allies} ${allies === 1 ? 'ally' : 'allies'} and ${enemies} ${enemies === 1 ? 'enemy' : 'enemies'} by role, normally at level ${assumedLevel(m)}. ` : ''}${m.fight.peak ? 'Level 18 comparison. ' : ''}Empty equipment slots add no stats. Results include leads at the time limit.</p>
      <details class="rules"><summary>Average combat results</summary>
        <div class="tactic-sides">${report('Full 5v5', result.team)}${report('Selected fight', result.duel)}</div>
      </details>`,
  }
}
