import { goalLabels } from './ranking-labels.js'
import { buildIcon } from './build-icons.js'
import { buildTitle } from './tournament-labels.js'
import { choiceButton, names } from './choices.js'
import { tankPartner } from './evolution.js'
import { roles } from './match.js'
import { art, esc } from './ui.js'

const guide = {
  overall: 'Duel a range of opposing heroes.',
  opponent: 'Find counterbuilds for each matchup separately.',
  'anti-tank': 'Fight opponents wearing tank gear.',
  burst: 'Deal as much damage as possible in the opening seconds.',
  sustain: 'Stay alive and heal in a longer duel.',
  support: 'Heal and shield your ally while both opponents target them in a 2v2.',
  tank: 'Survive a 1v1 duel and absorb damage with armor and shields.',
  'tank-mixed':
    'Both enemies focus you in a 2v2. The search pairs physical and magical hero tags when possible.',
  comeback: 'Fight at level 15 with four items against a level 18 full build.',
  scaling: 'Average the scores at 8, 18 and 30 minutes.',
  all: 'Run every ranking. The opponent filter applies only to Counter.',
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
  const defaultHero = db.heroes.has('kira') ? 'kira' : heroes[0].id
  let heroChosen = false
  const settings = {
    hero: defaultHero,
    role: 'auto',
    goal: 'overall',
    opponent: '',
    generations: 3,
  }

  root.innerHTML = '<div class="evo-view"></div>'
  const box = root.firstElementChild
  function render() {
    const { goal } = settings
    const against = goal === 'opponent' || goal === 'all'
    if (!heroChosen) settings.hero = against ? 'all' : defaultHero
    const { hero } = settings
    const opponents = { ...roster }
    delete opponents[hero]
    if (against && settings.opponent === hero) settings.opponent = ''
    const subjectsPerTarget = hero === 'all' ? heroes.length - 1 : 1
    const matchups = subjectsPerTarget * (settings.opponent ? 1 : Object.keys(opponents).length)
    const auto = hero === 'all' ? 'First listed role' : `Auto · ${db.heroes.get(hero).roles[0]}`
    const broad = hero === 'all' || goal === 'all' || (against && !settings.opponent)
    box.innerHTML = `<p>Evolve builds for one goal or all ten. Your search starts fresh and uses the same scoring rules as published goal rankings.</p>
      <div class="evo-fields">
        ${field('hero', 'Hero', { all: 'All heroes', ...roster }, hero)}
        ${field('role', 'Role', { auto, ...names(roles) }, settings.role)}
        ${field('goal', 'Ranking', goals, goal)}
        ${field('generations', 'Generations', generations, settings.generations)}
        ${against ? field('opponent', 'Opponent', { '': 'All opponents', ...opponents }, settings.opponent) : ''}
      </div>
      <p class="save-meta">${esc(describe(goal, seconds, db.heroes.get(settings.opponent)))}</p>
      ${against ? `<p class="save-meta">Counter · ${matchups.toLocaleString('en')} ${matchups === 1 ? 'matchup' : 'matchups'}. First, the search finds each opponent’s winning builds in the other nine rankings. Then it tests counters against those builds. Heroes never face themselves.</p>` : ''}
      <details class="evo-note"><summary>How the search works</summary>
        <p class="save-meta">The search starts with suggested builds, combines successful choices and tries new builds. Each build has six Tier 3 items. Only stacking and evolving items keep their position. Two contenders and the Hero fit build advance to a separate test. The In game timer sets the base duration, currently ${esc(seconds)}s.</p>
      </details>
      ${broad ? '<p class="save-meta">This search may take a long time. Review the workload before starting.</p>' : ''}
      <button class="primary" data-evo-prepare>Prepare search</button>`
    for (const key of Object.keys(settings)) {
      const button = box.querySelector(`[data-evo-${key}]`)
      if (button)
        button.onchange = () => {
          if (key === 'hero') heroChosen = true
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

function counterScores(db, row) {
  const opponent = db.heroes.get(row.opponents[0][0])
  const scores = [...row.counters.entries()].sort((a, b) => a[1].score - b[1].score)
  return `<details data-evo-matchups class="evo-note">
    <summary>Against ${esc(opponent.name)} · ${scores.length} ${scores.length === 1 ? 'build' : 'builds'}</summary>
    <p class="save-meta">Your score against each winning build, lowest first. Tap a ranking to see the opponent’s gear.</p>
    ${scores
      .map(
        ([i, { goals, score }]) => `<details data-evo-counter="${i}"><summary>
      <span>${goals.map((goal) => esc(goalLabels[goal])).join(' · ')}</span><strong>${points(score)}</strong>
    </summary><div></div></details>`,
      )
      .join('')}
  </details>`
}

function matchupScores(db, row) {
  if (row.goal === 'opponent') return counterScores(db, row)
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
          <span>${enemies.map((hero) => buildIcon(hero, 'hero')).join('')}</span>
          <span>${enemies.map((hero) => esc(hero.name)).join(' + ')}</span>
          <b>${points(score)}</b></div>`
      })
      .join('')}
  </details>`
}

export function showEvolution(db, root, report, preview, trial, signal) {
  const { rows = [], settings = report, load } = report
  const goals = load
    ? goalLabels
    : Object.fromEntries(Object.entries(goalLabels).filter(([id]) => rows.some((row) => row.goal === id)))
  let goal = Object.keys(goals)[0]
  if (!goal) {
    root.innerHTML = '<p class="save-meta" data-evo-status>No finalists have finished testing yet.</p>'
    return
  }
  const status = load ? 'Published goals' : report.complete ? 'Goal search complete' : 'Partial results'
  root.innerHTML = `<div class="evo-view">
    <div class="row"><strong data-evo-status>${status} · ${esc(settings.generations)} generations</strong>
      ${load ? `<a class="link" href="${esc(report.archive)}" download>All rankings (ZIP)</a>` : ''}
    </div>
    <div class="evo-fields">
      ${field('ranking', 'Ranking', goals, goal)}
      <div data-evo-target-field hidden></div>
    </div>
    <p data-evo-guide></p>
    <p class="save-meta"><strong>Final test · points out of 100</strong><br><span data-evo-weights></span></p>
    <details class="evo-note"><summary>How scoring works</summary>
      <p class="save-meta">Each goal has its own search. Two contenders and Hero fit face a separate final test. Only tested builds appear. Endgame standings use a different field and scoring system.</p>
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
  const targets = new Set(rows.filter((row) => row.goal === 'opponent').map((row) => row.opponents[0][0]))
  const opponents = [...db.heroes.values()]
    .filter((h) => load || targets.has(h.id))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'))
  const targetField = root.querySelector('[data-evo-target-field]')
  if (opponents.length > 1)
    targetField.innerHTML = field(
      'target',
      'Opponent',
      {
        ...(load ? { '': 'Choose a hero' } : {}),
        ...Object.fromEntries(opponents.map((h) => [h.id, h.name])),
      },
      load ? '' : opponents[0].id,
    )
  const target = targetField.querySelector('[data-evo-target]')
  let ranked, matches, cursor, request
  signal?.addEventListener('abort', () => request?.abort(), { once: true })

  function append() {
    if (!matches.length) list.innerHTML = '<p class="save-none">No matching builds</p>'
    for (const { row, rank } of matches.slice(cursor, cursor + 24)) {
      list.insertAdjacentHTML(
        'beforeend',
        `<details data-evo-row><summary>
        ${art(hero(row), 'hero')}<span>${esc(hero(row).name)} · ${esc(row.player.role)}
        <span class="save-meta">${buildTitle(row.name)}</span></span>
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
        for (const card of details.querySelectorAll('[data-evo-counter]')) {
          card.ontoggle = () => {
            if (card.open && !card.lastElementChild.childElementCount)
              card.lastElementChild.innerHTML = preview(row.counters[Number(card.dataset.evoCounter)].player)
          }
        }
      }
    }
    cursor += 24
    more.hidden = cursor >= matches.length
  }

  function search() {
    if (!ranked) return
    const term = filter.value.trim().toLowerCase()
    matches = ranked.filter(({ row }) => hero(row).name.toLowerCase().includes(term))
    cursor = 0
    list.replaceChildren()
    append()
  }

  // The hero filter preserves rank in the selected goal's complete field.
  async function showGoal() {
    goal = ranking.value
    const counter = goal === 'opponent'
    const opponent = target?.value ?? opponents[0]?.id
    targetField.hidden = !counter || !target
    root.querySelector('[data-evo-guide]').textContent = describe(
      goal,
      settings.seconds,
      db.heroes.get(opponent),
    )
    root.querySelector('[data-evo-weights]').textContent = weights[goal]
    root.querySelector('[data-evo-panel]').textContent =
      goal === 'opponent'
        ? 'Each finalist plays nine fresh pairs of duels against the opponent’s winning builds. A build that wins several rankings counts once. Each distinct build carries equal weight.'
        : goal === 'tank-mixed'
          ? 'Every other hero takes a turn as the first attacker listed. Partners can repeat. Each pair counts equally.'
          : 'Each finalist faces every other hero in paired fights. Each opposing hero counts equally.'
    let results = rows
    if (load) {
      request?.abort()
      ranked = undefined
      more.hidden = true
      if (counter && !opponent) {
        list.innerHTML = '<p class="save-meta" role="status">Choose an opponent to see counter builds.</p>'
        return
      }
      request = new AbortController()
      const current = request.signal
      list.innerHTML = '<p role="status">Loading builds…</p>'
      try {
        const page = await load(goal, counter ? opponent : '', current)
        if (current.aborted || !root.isConnected) return
        results = page.rows
      } catch (reason) {
        if (current.aborted || !root.isConnected) return
        list.innerHTML = `<p class="loss" role="alert">${esc(reason.message)}</p>
          <button class="secondary" data-retry-ranking>Retry ranking</button>`
        list.querySelector('button').onclick = showGoal
        return
      }
    }
    const sorted = results
      .filter((row) => row.goal === goal && (!counter || row.opponents[0][0] === opponent))
      .sort((a, b) => b.score - a.score)
    let rank
    ranked = sorted.map((row, i) => {
      if (!i || row.score !== sorted[i - 1].score) rank = i + 1
      return { row, rank }
    })
    search()
  }
  ranking.onchange = showGoal
  if (target) target.onchange = showGoal
  filter.oninput = search
  more.onclick = append
  showGoal()
}
