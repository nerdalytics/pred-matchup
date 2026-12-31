// Diagnostics stay in short-lived Actions artifacts. They never enter
// packed scores, checkpoints, public standings or the simulation fingerprint.
import { availableParallelism } from 'node:os'
import { fightsPerPair } from '../tournament-engine.js'

export function timer() {
  const started = Date.now()
  const start = performance.now()
  const cpu = process.cpuUsage()
  return () => {
    // All threads in the process, including V8 helpers and the coordinator.
    const { user, system } = process.cpuUsage(cpu)
    const seconds = (performance.now() - start) / 1000
    return { started, seconds, cpu: (user + system) / 1e6, cores: availableParallelism() }
  }
}

function add(map, key, count, micros) {
  const total = map.get(key) ?? { count: 0, micros: 0 }
  total.count += count
  total.micros += micros
  map.set(key, total)
}

export function scoreMeter(heroes, part, workers) {
  const stop = timer()
  const matchups = new Map()
  let pairs = 0
  return {
    record([i, j], micros) {
      pairs++
      const a = i % heroes
      const b = j % heroes
      // Both seats and all builds share one counter for each hero matchup.
      add(matchups, Math.min(a, b) * heroes + Math.max(a, b), 1, micros)
    },
    finish() {
      return {
        ...stop(),
        key: part.key,
        index: part.index,
        workers,
        fights: pairs * fightsPerPair,
        reused: part.end - part.start - pairs,
        matchups: [...matchups],
      }
    },
  }
}

function slowest(heroes, matchups, limit) {
  // Avoid reporting isolated cold starts as the most costly matchup.
  return matchups
    .filter(([, value]) => value.count >= 16)
    .sort(([, a], [, b]) => b.micros / b.count - a.micros / a.count)
    .slice(0, limit)
    .map(([key, { count, micros }]) => {
      const ms = micros / (count * fightsPerPair * 1000)
      return `${heroes[Math.floor(key / heroes.length)]} vs ${heroes[key % heroes.length]} (${ms.toFixed(2)})`
    })
    .join(', ')
}

function ratio(n, d) {
  return d > 0 ? (n / d).toFixed(2) : '—'
}

function row(name, { cores, seconds, cpu, fights }) {
  const cells = [
    name,
    cores.toFixed(0),
    fights.toFixed(0),
    seconds.toFixed(2),
    cpu.toFixed(2),
    ratio(100 * cpu, cores * seconds),
    ratio(fights, seconds),
    ratio(cpu * 1000, fights),
  ]
  return `| ${cells.join(' | ')} |`
}

export function scoreSummary(heroes, parts, selection) {
  const first = Math.min(...parts.map((p) => p.started))
  const last = Math.max(...parts.map((p) => p.started + p.seconds * 1000))
  const span = (last - first) / 1000
  const times = parts.map((p) => p.seconds)
  const spread = Math.max(...times) - Math.min(...times)
  const sum = (field) => parts.reduce((total, p) => total + p[field], 0)
  const available = parts.reduce((n, p) => n + p.cores * p.seconds, 0)
  const matchups = new Map()
  for (const part of parts)
    for (const [key, { count, micros }] of part.matchups) add(matchups, key, count, micros)
  const top = slowest(heroes, [...matchups], 5)
  return [
    '',
    '### Endgame performance',
    '',
    `Scoring took ${span.toFixed(2)} s from first start to last finish · ${ratio(sum('fights'), span)} fights/s · ${spread.toFixed(2)} s between fastest and slowest durations.`,
    '',
    `Scoring and selection used ${ratio(sum('seconds') + selection.seconds, 60)} runner-minutes and ${(sum('cpu') + selection.cpu).toFixed(2)} CPU seconds. Excludes setup, transfers and publication.`,
    '',
    '| Part | vCPUs | New fights | Wall s | CPU s | CPU % | Fights/s | CPU s/1k fights |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
    ...parts.map((p, i) => row(String(i), p)),
    row('Select + verify', selection),
    '',
    `Combined scoring · ${ratio(100 * sum('cpu'), available)}% of available CPU time across all threads · ${ratio(sum('cpu') * 1000, sum('fights'))} CPU seconds per 1,000 fights.`,
    '',
    '| Part | Workers | Reused pairs | Highest worker CPU ms/fight (16+ pairs) |',
    '|---|---:|---:|---|',
    ...parts.map(
      (p, i) =>
        `| ${i} | ${p.workers.toFixed(0)} | ${p.reused.toFixed(0)} | ${slowest(heroes, p.matchups, 1) || '—'} |`,
    ),
    '',
    top &&
      `Highest mean worker CPU ms/fight across all parts, including build projection (16+ pairs) · ${top}`,
  ].join('\n')
}
