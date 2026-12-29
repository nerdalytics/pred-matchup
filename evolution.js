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

export function searchJobs(db, { hero, role, goal, generations, opponent, seconds }) {
  const roster = [...db.heroes.keys()]
  if (roster.length < 2 || (hero !== 'all' && !db.heroes.has(hero)))
    throw new Error('Choose a valid hero or all heroes.')
  if (role !== 'auto' && !roles.includes(role)) throw new Error('Choose a valid role or auto.')
  if (goal !== 'all' && !goals.includes(goal)) throw new Error('Unknown ranking goal.')
  if (!Number.isInteger(generations) || generations < 2 || generations > 20)
    throw new Error('Choose 2 to 20 generations.')
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > 60) invalid()
  if (goal === 'all' || goal === 'opponent') {
    if (!db.heroes.has(opponent) || opponent === hero)
      throw new Error('Choose a different hero as --opponent.')
  } else if (opponent !== '') throw new Error('Only the counter ranking uses an opponent.')
  const jobs = []
  for (const id of hero === 'all' ? roster : [hero]) {
    const rivals = roster.filter((h) => h !== id)
    for (const target of goal === 'all' ? goals : [goal]) {
      const counter = target === 'opponent'
      if (counter && id === opponent) continue
      const panel = counter ? [opponent] : rivals
      jobs.push({
        hero: id,
        goal: target,
        role: role === 'auto' ? db.heroes.get(id).roles[0] : role,
        panel,
        trials: counter ? 8 : panel.length,
        seed: 1 + roster.indexOf(id) * goals.length + goals.indexOf(target),
      })
    }
  }
  return jobs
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

function checkedRows(db, jobs, rows) {
  if (!Array.isArray(rows) || rows.length > jobs.length * 3 || rows.length % 3) invalid()
  const cache = new Map()
  const seen = new Set()
  return rows.map((row, i) => {
    const job = jobs[Math.floor(i / 3)]
    const entry = checkBuild(db, cache, job, row)
    const key = JSON.stringify([job.goal, entry.player])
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
      if (!Array.isArray(pair) || pair.length !== 2 || pair[0] !== job.panel[j] || !score(pair[1])) invalid()
      return pair
    })
    return {
      ...entry,
      goal: job.goal,
      training: row.training,
      opponents,
      score: mean(opponents.map((pair) => pair[1])),
    }
  })
}

export function readEvolutionResults(db, file, balance) {
  if (file?.version !== 2 || file.mode !== 'evolution' || !file.settings) invalid()
  if (!balance || balance !== file.balance)
    throw new Error('Balance or simulation changed. These results are out of date.')
  const jobs = searchJobs(db, file.settings)
  const rows = checkedRows(db, jobs, file.rows)
  if (!rows.length || file.complete !== (rows.length === jobs.length * 3)) invalid()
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
  const index = goals.indexOf(goal) * 1024 + [...db.heroes.keys()].indexOf(opponent) * 8 + trial + 1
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
  const byHero = new Map([...groups, ...starters].map((group) => [group[0].player.hero, group]))
  const cache = new Map()
  const openings = new Map()
  let total = 0,
    fights = 0
  for (const job of jobs) {
    if (!openings.has(job.hero))
      openings.set(
        job.hero,
        byHero.get(job.hero).map((p) => checkBuild(db, cache, job, p)),
      )
    job.opening = openings.get(job.hero)
    job.trainingPanel = trainingPanel(db, job)
    job.offset = total
    job.trainingCount = 4 * (job.opening.length + (generations - 1) * populationSize)
    const evaluations = job.trainingCount + 3 * job.trials
    total += evaluations
    fights += evaluations * (job.goal === 'scaling' ? 6 : 2)
  }
  if (fight.seconds !== settings.seconds) invalid()
  const initial = (index) => ({ index, generation: 1, population: jobs[index]?.opening ?? [], scores: [] })
  const start = () => ({ ...initial(0), done: 0, rows: [] })

  function validate(s) {
    if (
      !Number.isSafeInteger(s?.index) ||
      s.index < 0 ||
      s.index > jobs.length ||
      !Number.isSafeInteger(s.done) ||
      !Array.isArray(s.rows) ||
      s.rows.length !== s.index * 3 ||
      !Array.isArray(s.population) ||
      !Array.isArray(s.scores) ||
      !s.scores.every(score)
    )
      invalid()
    for (const [i, row] of checkedRows(db, jobs, s.rows).entries()) {
      if (row.score !== s.rows[i].score || JSON.stringify(row.player) !== JSON.stringify(s.rows[i].player))
        invalid()
    }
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
    const work = []
    for (let i = scores.length; i < count * population.length && work.length < size; i++) {
      const trial = i % count
      const offset = job.seed * 7 + (g - 1) * 4
      const opponent = final
        ? job.panel[trial % job.panel.length]
        : job.trainingPanel[(offset + trial) % job.trainingPanel.length]
      work.push([
        population[Math.floor(i / count)].player,
        opponent,
        job.goal,
        final
          ? validationSeed(db, job.goal, opponent, job.goal === 'opponent' ? trial : 0)
          : seed(job, g, trial),
      ])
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
    state.population.forEach((entry, i) => {
      const scores = state.scores.slice(i * job.trials, (i + 1) * job.trials)
      const opponents = job.panel.map((hero, k) => [hero, job.goal === 'opponent' ? mean(scores) : scores[k]])
      state.rows.push({ ...entry, goal: job.goal, score: mean(scores), opponents })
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
  return { start, validate, tasks, batch, total, fights }
}
