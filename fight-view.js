import { choiceButton } from './choices.js'
import { icon } from './icons.js'
import { esc } from './ui.js'
import { assumedLevel, duelSeats } from './fight-profile.js'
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

const label = (db, m, i) =>
  db.heroes.get(m.players[i].hero)?.name || (i === 0 ? 'You' : i < 5 ? `Ally ${i}` : `Enemy ${i - 4}`)
const lookup = (db, m, start) =>
  Object.fromEntries(Array.from({ length: 5 }, (_, idx) => [`p${start + idx}`, label(db, m, start + idx)]))

export function fightPanel(db, m) {
  const f = m.fight
  const known = m.players.filter((p) => p.hero).length
  return `<details class="fight" ${f.expanded ? 'open' : ''}>
    <summary>
      <span class="fight-title">${icon('In game', 17)} Simulated win chance <b data-duration>${f.seconds}s</b>${icon('down', 16)}</span>
      <span data-team-odds aria-live="polite">Calculating…</span>
      <span class="sample-note" data-completeness>${known}/10 heroes entered</span>
    </summary>
    <div class="fight-body">
      ${slider('Fight duration', 'seconds', f.seconds, 5, 60, 's')}
      <div class="duel">
        <small>Head to head</small>
        <div class="duel-pair">${['ally', 'enemy']
          .map((key, i) =>
            choiceButton(
              i ? 'Duel opponent' : 'Duel hero',
              `data-fight="${key}"`,
              { auto: 'Automatic', ...lookup(db, m, i * 5) },
              f[key] === -1 ? 'auto' : `p${f[key]}`,
            ),
          )
          .join('')}</div>
        <div data-duel-odds aria-live="polite"></div>
      </div>
      <div data-fight-summary></div>
      <div class="fight-setting"><small>Fight conditions</small>
        <label><input type="checkbox" data-fight="peak" ${f.peak ? 'checked' : ''}> Compare everyone at level 18</label>
        ${choiceButton('Terrain', 'data-fight="terrain"', { open: 'Open ground', cliffs: 'Cliff cover' }, f.terrain)}
      </div>
      <div class="tactic-sides">${f.sides.map(tactics).join('')}</div>
      ${slider('Match minute · Vesh', 'minute', f.minute, 0, 60, ' min')}
      <details class="rules"><summary>How to read these chances</summary>
        <p>These are repeatable simulations of a fight. They don’t predict who destroys the enemy core. At the time limit, surviving heroes decide the winner, then remaining health as a fraction of maximum. Ties split the point.</p>
        <p>Open slots sample available heroes by role. Missing equipment stays empty. Unset ranks follow a sample leveling order. Aim applies to basic attacks and damaging casts. Jumps lower incoming basic hit chance by 10 points.</p>
        <p>Automatic Blink closes distance for melee and saves ranged heroes below 30% health. Cliff cover breaks contact once for 1.25s. These are scenario assumptions. The model uses a straight line, one main target per attack and simplified cast timings.</p>
        <p>Some passives, multi-hit abilities, movement, crowd control and item effects are incomplete. Eden stays in the selected stance. Wukong stays in Body stance. Estimates exclude player skill, map objectives and real terrain.</p>
        <div data-fight-gaps></div>
        <a href="https://github.com/nerdalytics/pred-matchup/blob/main/data/combat.md" target="_blank" rel="noopener">Model, sources and limitations ↗</a>
      </details>
    </div>
  </details>`
}

function odds(left, right, value) {
  const win = value ?? 50
  return `<span class="sim-values"><span>${esc(left)} <b>${win}%</b></span><span><b>${100 - win}%</b> ${esc(right)}</span></span>
    <span class="sim-track"><span style="width:${win}%"></span></span>`
}

function report(title, result) {
  const row = (stat, name) =>
    `<div><b>${Number(result.ours[stat].toFixed(1))}</b>${name}<b>${Number(result.theirs[stat].toFixed(1))}</b></div>`
  const metrics = {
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
  return `<section class="means"><h3>${title}</h3>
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

export function fightResults(db, m, result) {
  const picked = m.players.filter((p) => p.hero).length
  const pair = duelSeats(m)
  const names = pair.map((i) => (m.players[i].hero ? label(db, m, i) : 'Sampled hero'))
  const baseline = !result
  const note = baseline
    ? 'Even starting point · No fight data yet'
    : `${picked}/10 heroes entered · ${result.trials} simulated fights`
  const missing = m.players.map((p) => limitations(db, p)).join('')
  const gaps = missing ? `<strong>Unmodeled or partial effects</strong>${missing}` : ''
  return {
    team: odds('Your team', 'Enemy team', result?.team.win),
    duel: odds(...names, result?.duel.win),
    note,
    gaps,
    summary: baseline
      ? '<p>Pick a hero, enter equipment or adjust fight conditions to start simulating.</p>'
      : `<p>${picked < 10 ? `${10 - picked} open ${picked === 9 ? 'slot' : 'slots'} sampled at level ${assumedLevel(m)}. ` : ''}${m.fight.peak ? 'Level 18 comparison. ' : ''}Empty equipment slots add no stats. Results include leads at the time limit.</p>
      <details class="rules"><summary>Average combat results</summary>
        <div class="tactic-sides">${report('Team fight', result.team)}${report('Duel', result.duel)}</div>
      </details>`,
  }
}
