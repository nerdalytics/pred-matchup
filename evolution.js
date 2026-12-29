import { breed, populationSize } from './evolution-breed.js'
import { evolutionFights, mixedPartner } from './evolution-fights.js'
import { roles } from './match.js'
import { inventories } from './tournament-space.js'
import { loadouts } from './tournament-loadouts.js'

export const goalLabels = {
  overall: 'Overall',
  opponent: 'Counter',
  'anti-tank': 'Anti-tank',
  burst: 'Burst',
  sustain: 'Sustain',
  support: 'Support',
  tank: 'Tank 1v1',
  'tank-mixed': 'Tank 2v2',
  comeback: 'Comeback',
  scaling: 'Scaling',
}
const goals = Object.keys(goalLabels)
const mean = (a) => a.reduce((sum, n) => sum + n, 0) / a.length
const score = (n) => Number.isFinite(n) && n >= 0 && n <= 1
const invalid = () => {
  throw new Error('Invalid evolutionary search data.')
}

const otherGoals = goals.filter((g) => g !== 'opponent')

// A job writes three consecutive rows. Run each required ranking once,
// then give every directed counter its own population and opponent panel.
export function searchJobs(db, { hero, role, goal, generations, opponent = '', seconds }) {
  const roster = [...db.heroes.keys()]
  if (roster.length < 2 || (hero !== 'all' && !db.heroes.has(hero)))
    throw new Error('Choose a valid hero or all heroes.')
  if (role !== 'auto' && !roles.includes(role)) throw new Error('Choose a valid role or auto.')
  if (goal !== 'all' && !goals.includes(goal)) throw new Error('Unknown ranking goal.')
  if (!Number.isInteger(generations) || generations < 2 || generations > 20)
    throw new Error('Choose 2 to 20 generations.')
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 60) invalid()
  const counter = goal === 'all' || goal === 'opponent'
  if (opponent !== '' && !counter) throw new Error('Only the counter ranking uses an opponent.')
  if (opponent !== '' && (!db.heroes.has(opponent) || opponent === hero))
    throw new Error('Choose a different hero as --opponent.')

  const jobs = []
  const starts = { rows: 0, discoveries: 0 }
  const subjects = hero === 'all' ? roster : [hero]
  const primary = (id) => db.heroes.get(id).roles[0]
  const selected = (id) => (role === 'auto' ? primary(id) : role)
  const sources = new Map()
  function add(id, ranking, lane, panel, bucket, rivals) {
    const base = 1 + roster.indexOf(id) * goals.length + goals.indexOf(ranking)
    const job = {
      hero: id,
      goal: ranking,
      role: lane,
      panel,
      bucket,
      row: starts[bucket],
      trials: rivals ? otherGoals.length : panel.length,
      seed: rivals ? base + (roster.indexOf(panel[0]) + 1) * roster.length * goals.length : base,
      sources: rivals,
    }
    starts[bucket] += 3
    jobs.push(job)
    return job
  }
  function rank(id, lane, targets, bucket) {
    const panel = roster.filter((h) => h !== id)
    const rankings = targets.map((target) => add(id, target, lane, panel, bucket))
    if (lane === primary(id)) sources.set(id, rankings)
  }
  if (goal !== 'opponent') {
    for (const id of subjects) rank(id, selected(id), goal === 'all' ? otherGoals : [goal], 'rows')
  }
  if (counter) {
    const targets = (opponent ? [opponent] : roster).filter((id) => subjects.some((h) => h !== id))
    for (const id of targets) {
      if (!sources.has(id)) rank(id, primary(id), otherGoals, 'discoveries')
    }
    for (const id of subjects)
      for (const target of targets) {
        if (id !== target) add(id, 'opponent', selected(id), [target], 'rows', sources.get(target))
      }
  }
  return jobs
}

// Within a ranking the final score decides. Preserve baseline-first order
// on ties. A build winning several rankings is still just one opponent.
function winners(job, state) {
  const builds = new Map()
  for (const source of job.sources) {
    const finalists = state[source.bucket].slice(source.row, source.row + 3)
    if (finalists.length !== 3) invalid()
    const { player } = finalists.reduce((best, row) => (row.score > best.score ? row : best))
    const key = JSON.stringify(player)
    if (!builds.has(key)) builds.set(key, { player, goals: [] })
    builds.get(key).goals.push(source.goal)
  }
  return [...builds.values()]
}

// Keep opponents on their usual roles even when the subject tries another one.
export function alternateRoles(db, settings) {
  return [
    ...new Set(
      searchJobs(db, settings)
        .filter((j) => j.role !== db.heroes.get(j.hero).roles[0])
        .map((j) => j.hero),
    ),
  ]
}

function checkBuild(db, cache, job, entry) {
  const { player: p, name } = entry
  if (
    p?.hero !== job.hero ||
    p.role !== job.role ||
    p.level !== 18 ||
    !Array.isArray(p.items) ||
    p.items.length !== 6 ||
    !Array.isArray(p.minors) ||
    p.minors.length !== 2 ||
    typeof name !== 'string' ||
    name.length > 240
  )
    invalid()
  if (!cache.has(p.hero)) cache.set(p.hero, { gear: inventories(db, p.hero), draft: loadouts(db, p.hero) })
  const { gear, draft } = cache.get(p.hero)
  const rank = gear.indexOf(p.items)
  const choice = draft.indexOf(p)
  if (rank < 0n || choice < 0 || !gear.at(rank).every((item, i) => item === p.items[i])) invalid()
  const clean = draft.at(choice)
  clean.items = [...p.items]
  return { player: clean, name }
}

// Keep opponent builds once in the export. Reconstruct the panel from the
// validated prerequisite results so a file cannot supply an unrelated build.
function checkedRows(db, jobs, state, checkpoint = false) {
  if (!Array.isArray(state.rows) || !Array.isArray(state.discoveries)) invalid()
  const count = (state.rows.length + state.discoveries.length) / 3
  if (!Number.isInteger(count) || count > jobs.length) invalid()
  const cache = new Map()
  const clean = { rows: [], discoveries: [] }
  for (const job of jobs.slice(0, count)) {
    const panel = job.sources && winners(job, clean)
    const seen = new Set()
    for (const row of state[job.bucket].slice(job.row, job.row + 3)) {
      const entry = checkBuild(db, cache, job, row)
      const key = JSON.stringify(entry.player)
      if (
        seen.has(key) ||
        row.goal !== job.goal ||
        !score(row.training) ||
        !Array.isArray(row.opponents) ||
        row.opponents.length !== job.panel.length
      )
        invalid()
      seen.add(key)
      const opponents = row.opponents.map((pair, j) => {
        if (!Array.isArray(pair) || pair.length !== 2 || pair[0] !== job.panel[j] || !score(pair[1]))
          invalid()
        return pair
      })
      const result = {
        ...entry,
        goal: job.goal,
        training: row.training,
        opponents,
        score: mean(opponents.map((pair) => pair[1])),
      }
      if (panel) {
        const scores = row.counterScores
        if (
          !Array.isArray(scores) ||
          scores.length !== panel.length ||
          !scores.every(score) ||
          mean(scores) !== result.score
        )
          invalid()
        result.counterScores = scores
        if (!checkpoint) result.counters = panel.map((enemy, i) => ({ ...enemy, score: scores[i] }))
      } else if (row.counterScores !== undefined) invalid()
      if (checkpoint && (row.score !== result.score || key !== JSON.stringify(row.player))) invalid()
      clean[job.bucket].push(result)
    }
    if (seen.size !== 3) invalid()
  }
  return clean.rows
}

export function readEvolutionResults(db, file, balance) {
  if (file?.version !== 2 || file.mode !== 'evolution' || !file.settings) invalid()
  if (!balance || balance !== file.balance)
    throw new Error('Balance or simulation changed. These results are out of date.')
  const jobs = searchJobs(db, file.settings)
  const rows = checkedRows(db, jobs, file)
  if (!rows.length || file.complete !== (rows.length + file.discoveries.length === jobs.length * 3)) invalid()
  return { settings: file.settings, complete: file.complete, rows }
}

export function evolutionResults(manifest, engine, state) {
  engine.validate(state)
  if (!state.rows.length) throw new Error('Finish a ranking before exporting.')
  return {
    version: 2,
    mode: 'evolution',
    balance: manifest.balance,
    settings: manifest.settings,
    complete: state.done === engine.total,
    rows: state.rows,
    discoveries: state.discoveries,
  }
}

// Give all candidates in a generation the same opponents and random draws.
// Reserve a separate seed range for the final panel. The seed of a job never
// depends on the order of the jobs, task batch sizes or the worker count.
function seed(job, generation, index) {
  return Math.imul((job.seed * 32 + generation) * 1024 + index, 2654435761) >>> 0
}

// The validation seed is shared across subjects facing the same rival.
// The mixed ranking can therefore recover both enemy names from its export.
function validationSeed(db, goal, opponent, trial = 0) {
  const stride = goal === 'opponent' ? 16 : 8
  const index = goals.indexOf(goal) * 1024 + [...db.heroes.keys()].indexOf(opponent) * stride + trial + 1
  return Math.imul(index, 2654435761) >>> 0
}

export function tankPartner(db, hero, opponent) {
  return mixedPartner(db, hero, opponent, validationSeed(db, 'tank-mixed', opponent)) ?? hero
}

// Balance the solo tank's training panel between magical and physical
// opponents. Hybrids alternate between panels. All face the final test.
function trainingPanel(db, job) {
  if (job.goal !== 'tank') return job.panel
  const magical = [],
    physical = []
  for (const id of job.panel) {
    const { tags } = db.heroes.get(id)
    if (tags.includes('magical') && (!tags.includes('physical') || magical.length < physical.length))
      magical.push(id)
    else physical.push(id)
  }
  if (!magical.length || !physical.length) return job.panel
  return Array.from({ length: Math.max(magical.length, physical.length) }, (_, i) => [
    magical[i % magical.length],
    physical[i % physical.length],
  ]).flat()
}

export function evolution(db, { groups, starters = [], settings, fight }) {
  const jobs = searchJobs(db, settings)
  const { generations } = settings
  const keyOf = (p) => [p.hero, p.role].join('/')
  const byHero = new Map([...groups, ...starters].map((group) => [keyOf(group[0].player), group]))
  const cache = new Map()
  const openings = new Map()
  let total = 0,
    fights = 0
  for (const job of jobs) {
    const key = keyOf(job)
    if (!openings.has(key))
      openings.set(
        key,
        byHero.get(key).map((p) => checkBuild(db, cache, job, p)),
      )
    job.opening = openings.get(key)
    job.trainingPanel = trainingPanel(db, job)
    job.offset = total
    job.trainingCount = 4 * (job.opening.length + (generations - 1) * populationSize)
    const evaluations = job.trainingCount + 3 * job.trials
    total += evaluations
    fights += evaluations * (job.goal === 'scaling' ? 6 : 2)
  }
  if (fight.seconds !== settings.seconds) invalid()
  const initial = (index) => ({ index, generation: 1, population: jobs[index]?.opening ?? [], scores: [] })
  const start = () => ({ ...initial(0), done: 0, rows: [], discoveries: [] })

  function validate(s) {
    if (
      !Number.isSafeInteger(s?.index) ||
      s.index < 0 ||
      s.index > jobs.length ||
      !Number.isSafeInteger(s.done) ||
      !Array.isArray(s.rows) ||
      !Array.isArray(s.discoveries) ||
      s.rows.length + s.discoveries.length !== s.index * 3 ||
      !Array.isArray(s.population) ||
      !Array.isArray(s.scores) ||
      !s.scores.every(score)
    )
      invalid()
    checkedRows(db, jobs, s, true)
    const job = jobs[s.index]
    if (!job) {
      if (s.done !== total || s.population.length || s.scores.length) invalid()
      return true
    }
    const g = s.generation
    const final = g === generations + 1
    const n = final ? 3 : g === 1 ? job.opening.length : populationSize
    const prior = g === 1 ? 0 : 4 * (job.opening.length + (g - 2) * populationSize)
    if (
      !Number.isInteger(g) ||
      g < 1 ||
      g > generations + 1 ||
      s.population.length !== n ||
      s.scores.length >= n * (final ? job.trials : 4) ||
      s.done !== job.offset + prior + s.scores.length ||
      (g > 1 && !score(s.baseline))
    )
      invalid()
    const unique = new Set()
    for (const entry of s.population) {
      const key = JSON.stringify(checkBuild(db, cache, job, entry).player)
      if (unique.has(key) || key !== JSON.stringify(entry.player) || (final && !score(entry.training)))
        invalid()
      unique.add(key)
    }
    return true
  }

  function tasks(state, size) {
    const job = jobs[state.index]
    if (!job) return []
    const { generation: g, population, scores } = state
    const final = g > generations
    const count = final ? job.trials : 4
    const panel = job.sources && winners(job, state)
    const work = []
    for (let i = scores.length; i < count * population.length && work.length < size; i++) {
      const trial = i % count
      const offset = job.seed * 7 + (g - 1) * 4
      const opponent = final
        ? job.panel[trial % job.panel.length]
        : job.trainingPanel[(offset + trial) % job.trainingPanel.length]
      const task = [
        population[Math.floor(i / count)].player,
        opponent,
        job.goal,
        final
          ? validationSeed(db, job.goal, opponent, job.goal === 'opponent' ? trial : 0)
          : seed(job, g, trial),
      ]
      if (panel) task.push(panel[((final ? 0 : (g - 1) * 4) + trial) % panel.length].player)
      work.push(task)
    }
    return work
  }

  function select(state, job) {
    const ranked = state.population.map((entry, i) => ({
      ...entry,
      training: mean(state.scores.slice(i * 4, i * 4 + 4)),
    }))
    if (state.generation === 1) state.baseline = ranked[0].training
    ranked.sort((a, b) => b.training - a.training)
    state.generation++
    if (state.generation <= generations) {
      state.population = breed(db, ranked, state.generation, seed(job, state.generation, 0))
    } else {
      const baseline = job.opening[0]
      const key = JSON.stringify(baseline.player)
      const same = (entry) => JSON.stringify(entry.player) === key
      state.population = [
        ranked.find(same) ?? { ...baseline, training: state.baseline },
        ...ranked.filter((p) => !same(p)).slice(0, 2),
      ]
    }
  }

  function finish(state, job) {
    const panel = job.sources && winners(job, state)
    state.population.forEach((entry, i) => {
      const scores = state.scores.slice(i * job.trials, (i + 1) * job.trials)
      const row = { ...entry, goal: job.goal }
      if (panel) {
        row.counterScores = panel.map((_, k) => mean(scores.filter((_, trial) => trial % panel.length === k)))
        row.score = mean(row.counterScores)
        row.opponents = [[job.panel[0], row.score]]
      } else {
        row.score = mean(scores)
        row.opponents = job.panel.map((hero, k) => [hero, scores[k]])
      }
      state[job.bucket].push(row)
    })
    Object.assign(state, initial(state.index + 1))
    delete state.baseline
  }

  let evaluate
  function batch(state, size, _collect, computed) {
    const work = tasks(state, size)
    if (!work.length) return state
    if (!computed) evaluate ??= evolutionFights(db, groups, settings.seconds)
    const results = computed ?? work.map((task) => evaluate(...task))
    if (results.length !== work.length || !results.every(score)) invalid()
    state.scores.push(...results)
    state.done += results.length
    const job = jobs[state.index]
    const final = state.generation > generations
    if (state.scores.length === state.population.length * (final ? job.trials : 4)) {
      if (final) finish(state, job)
      else select(state, job)
      state.scores = []
    }
    return state
  }
  const counterCount = jobs.filter((j) => j.sources).length
  return {
    start,
    validate,
    tasks,
    batch,
    total,
    fights,
    counterCount,
    rankingCount: jobs.length - counterCount,
  }
}
