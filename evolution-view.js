import { choiceButton, names } from './choices.js'
import { goalLabels, tankPartner } from './evolution.js'
import { roles } from './match.js'
import { art, esc } from './ui.js'

const guide = {
  overall: 'Duel a range of opposing heroes.',
  opponent: 'Find builds that counter one opposing hero.',
  'anti-tank': 'Fight opponents wearing tank gear.',
  burst: 'Deal as much damage as possible in the opening seconds.',
  sustain: 'Stay alive and heal in a longer duel.',
  support: 'Heal and shield your ally while both opponents target them in a 2v2.',
  tank: 'Survive a 1v1 duel and absorb damage with armor and shields.',
  'tank-mixed':
    'Both enemies focus you in a 2v2. The search pairs physical and magical hero tags when possible.',
  comeback: 'Fight at level 15 with four items against a level 18 full build.',
  scaling: 'Average the scores at 8, 18 and 30 minutes.',
  all: 'Run each ranking separately. Only the counter ranking uses your chosen opponent.',
}

function describe(goal, seconds, opponent) {
  if (goal === 'all') return guide.all
  const timer = goal === 'burst' ? 5 : goal === 'sustain' ? Math.max(30, seconds) : seconds
  const objective = goal === 'opponent' && opponent ? `Counter ${opponent.name}.` : guide[goal]
  return `${timer}s limit · ${objective}`
}

const duel = '70% fight result and 30% health advantage.'
const damage = '50% fight result and 50% of enemy health removed.'
const weights = {
  overall: duel,
  opponent: duel,
  'anti-tank': damage,
  burst: damage,
  sustain: '50% fight result, 25% health left and 25% self-healing.',
  support: '40% fight result, 20% ally survival and 40% healing and shields given to your ally.',
  tank: '40% fight result, 20% survival, 20% health left and 20% damage absorbed by armor and shields.',
  'tank-mixed':
    '40% fight result, 20% your survival, 20% team health left and 20% damage absorbed by your armor and shields.',
  comeback: duel,
  scaling: `Each stage uses ${duel}`,
}

const points = (score) => (100 * score).toFixed(1)
const generations = Object.fromEntries(Array.from({ length: 19 }, (_, i) => [i + 2, String(i + 2)]))
function field(key, label, options, value) {
  return `<div class="evo-field"><span class="save-meta">${esc(label)}</span>
    ${choiceButton(label, `data-evo-${key}`, options, value)}</div>`
}

export function chooseEvolution(db, root, seconds, prepare) {
  const heroes = [...db.heroes.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'))
  const roster = Object.fromEntries(heroes.map((h) => [h.id, h.name]))
  const goals = { ...goalLabels, all: 'All rankings' }
  const settings = {
    hero: db.heroes.has('kira') ? 'kira' : heroes[0].id,
    role: 'auto',
    goal: 'overall',
    opponent: '',
    generations: 3,
  }

  root.innerHTML = '<div class="evo-view"></div>'
  const box = root.firstElementChild
  function render() {
    const { hero, goal } = settings
    const against = goal === 'opponent' || goal === 'all'
    const opponents = { ...roster }
    delete opponents[hero]
    if (against && !Object.hasOwn(opponents, settings.opponent)) settings.opponent = Object.keys(opponents)[0]
    const auto = hero === 'all' ? 'First listed role' : `Auto · ${db.heroes.get(hero).roles[0]}`
    const broad = hero === 'all' || goal === 'all'
    box.innerHTML = `<p>Each generation keeps promising builds and tests changes to items, crests, Eternals, blessings and augments.</p>
      <div class="evo-fields">
        ${field('hero', 'Hero', { all: 'All heroes', ...roster }, hero)}
        ${field('role', 'Role', { auto, ...names(roles) }, settings.role)}
        ${field('goal', 'Ranking', goals, goal)}
        ${field('generations', 'Generations', generations, settings.generations)}
        ${against ? field('opponent', 'Opponent', opponents, settings.opponent) : ''}
      </div>
      <p class="save-meta">${esc(describe(goal, seconds))}${against && hero === 'all' ? ' The opponent skips its own counter ranking.' : ''}</p>
      <details class="evo-note"><summary>How the search works</summary>
        <p class="save-meta">The search starts with suggested builds, combines successful choices and tries new builds. Each build has six Tier 3 items. Only stacking and evolving items keep their position. Two contenders and the Hero fit build advance to a separate test. The In game timer sets the base duration, currently ${esc(seconds)}s.</p>
      </details>
      ${broad ? '<p class="save-meta">This search may take a long time. Review the workload before starting.</p>' : ''}
      <button class="primary" data-evo-prepare>Prepare search</button>`
    for (const key of Object.keys(settings)) {
      const button = box.querySelector(`[data-evo-${key}]`)
      if (button)
        button.onchange = () => {
          settings[key] = key === 'generations' ? Number(button.value) : button.value
          render()
          box.querySelector(`[data-evo-${key}]`).focus({ preventScroll: true })
        }
    }
    box.querySelector('[data-evo-prepare]').onclick = () =>
      prepare({ ...settings, opponent: against ? settings.opponent : '' })
  }
  render()
}

function tankAverages(db, results) {
  const groups = { Physical: [], Magical: [], Hybrid: [] }
  for (const [id, score] of results) {
    const { tags } = db.heroes.get(id)
    if (tags.includes('physical')) groups[tags.includes('magical') ? 'Hybrid' : 'Physical'].push(score)
    else if (tags.includes('magical')) groups.Magical.push(score)
  }
  return `<div class="save-meta">Average score by opposing hero tag
    <dl class="evo-tags">${Object.entries(groups)
      .filter(([, scores]) => scores.length)
      .map(([label, scores]) => {
        const average = scores.reduce((sum, score) => sum + score, 0) / scores.length
        return `<div><dt>${label} (${scores.length})</dt><dd>${points(average)}</dd></div>`
      })
      .join('')}</dl>
    Hybrid heroes have both tags. Actual damage types can vary with abilities and gear.</div>`
}

function matchupScores(db, row) {
  const results = row.opponents.toSorted((a, b) => a[1] - b[1])
  const mixed = row.goal === 'tank-mixed'
  return `${row.goal === 'tank' ? tankAverages(db, results) : ''}
    <details data-evo-matchups class="evo-note">
    <summary>${mixed ? 'Enemy pairs' : 'Opponent scores'} · ${results.length}</summary>
    ${results
      .map(([id, score]) => {
        const enemies = [db.heroes.get(id)]
        if (mixed) enemies.push(db.heroes.get(tankPartner(db, row.player.hero, id)))
        return `<div class="evo-opponent">
          <span>${enemies.map((hero) => art(hero, 'hero')).join('')}</span>
          <span>${enemies.map((hero) => esc(hero.name)).join(' + ')}</span>
          <b>${points(score)}</b></div>`
      })
      .join('')}
  </details>`
}

export function showEvolution(db, root, report, preview, trial) {
  const { rows, settings } = report
  const goals = Object.fromEntries(
    Object.entries(goalLabels).filter(([id]) => rows.some((row) => row.goal === id)),
  )
  let goal = Object.keys(goals)[0]
  if (!goal) {
    root.innerHTML = '<p class="save-meta" data-evo-status>No finalists have finished testing yet.</p>'
    return
  }
  root.innerHTML = `<div class="evo-view">
    <strong data-evo-status>${report.complete ? 'Complete' : 'Partial results'} · ${esc(settings.generations)} generations</strong>
    ${field('ranking', 'Ranking', goals, goal)}
    <p data-evo-guide></p>
    <p class="save-meta">Ranks use the final test score out of 100. Only tested builds appear. Small differences may change in another fight.</p>
    <details class="evo-note"><summary>How scoring works</summary>
      <p class="save-meta" data-evo-weights></p>
      <p class="save-meta" data-evo-panel></p>
      <p class="save-meta">A win earns full result points and a draw earns half. Expand a build for its gear, draft choices and scores by opponent, lowest first.</p>
      <p class="save-meta">Scores measure the chosen goal. They cannot predict your win rate or guarantee the strongest possible build.</p>
    </details>
    <label class="search"><input type="search" data-evo-filter aria-label="Filter finalists by hero" placeholder="Find a hero"></label>
    <div data-evo-list></div>
    <button class="secondary" data-evo-more>Show more builds</button>
    </div>`

  const filter = root.querySelector('[data-evo-filter]')
  const list = root.querySelector('[data-evo-list]')
  const more = root.querySelector('[data-evo-more]')
  const ranking = root.querySelector('[data-evo-ranking]')
  const hero = (row) => db.heroes.get(row.player.hero)
  let ranked, matches, cursor

  function append() {
    if (!matches.length) list.innerHTML = '<p class="save-none">No matching builds</p>'
    for (const { row, rank } of matches.slice(cursor, cursor + 24)) {
      list.insertAdjacentHTML(
        'beforeend',
        `<details data-evo-row><summary>
        ${art(hero(row), 'hero')}<span>${esc(hero(row).name)} · ${esc(row.player.role)}
        <span class="save-meta">${esc(row.name)}</span></span>
        <strong>#${rank}<br>${points(row.score)}</strong></summary><div></div></details>`,
      )
      const details = list.lastElementChild
      details.ontoggle = () => {
        if (!details.open || details.querySelector('button')) return
        details.querySelector('div').innerHTML = `<div class="save-card">
           <span class="save-meta">Training ${points(row.training)} · Final test ${points(row.score)}</span>
           ${preview(row.player)}
           ${matchupScores(db, row)}
           <button class="primary" data-evo-open>Try in Heroes</button>
         </div>`
        details.querySelector('[data-evo-open]').onclick = () => trial(row.player)
      }
    }
    cursor += 24
    more.hidden = cursor >= matches.length
  }

  function search() {
    const term = filter.value.trim().toLowerCase()
    matches = ranked.filter(({ row }) => hero(row).name.toLowerCase().includes(term))
    cursor = 0
    list.replaceChildren()
    append()
  }

  // The hero filter preserves rank in the selected goal's complete field.
  function showGoal() {
    goal = ranking.value
    root.querySelector('[data-evo-guide]').textContent = describe(
      goal,
      settings.seconds,
      db.heroes.get(settings.opponent),
    )
    root.querySelector('[data-evo-weights]').textContent = weights[goal]
    root.querySelector('[data-evo-panel]').textContent =
      goal === 'opponent'
        ? 'Each finalist faces the selected opponent in eight fresh pairs of duels. The final score averages all 16 duels.'
        : goal === 'tank-mixed'
          ? 'Every other hero takes a turn as the first attacker listed. Partners can repeat. Each pair counts equally.'
          : 'Each finalist faces every other hero in paired fights. Each opposing hero counts equally.'
    const sorted = rows.filter((row) => row.goal === goal).sort((a, b) => b.score - a.score)
    let rank
    ranked = sorted.map((row, i) => {
      if (!i || row.score !== sorted[i - 1].score) rank = i + 1
      return { row, rank }
    })
    search()
  }
  ranking.onchange = showGoal
  filter.oninput = search
  more.onclick = append
  showGoal()
}
