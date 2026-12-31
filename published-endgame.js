import { seedCount, survivorCount } from './endgame-candidates.js'
import { fightsPerPair } from './tournament-engine.js'
import { generationLimit, validConfirmations } from './endgame.js'
import { recoverySeconds } from './fight.js'
import { bounded, hex, readBody, readIndex, roundCache, roundsFolder } from './tournament-index.js'

export const standingsLimit = 1024 * 1024

export function endgameIndex(file) {
  return (
    file?.version === 4 &&
    file.mode === 'endgame' &&
    file.seconds === 20 &&
    (file.recoverySeconds === undefined || file.recoverySeconds === recoverySeconds) &&
    hex(file.balance) &&
    file.target === generationLimit &&
    Number.isInteger(file.generation) &&
    file.generation >= 0 &&
    file.generation <= generationLimit &&
    hex(file.files?.all)
  )
}

// v1 snapshots can still be restored to serve their historical standings.
// Current snapshots add full-field knockouts, champion matchups and replays.
function validStats(index, file, n, games) {
  const { leaders, doubleKOs, validation, rows } = file
  if (index.recoverySeconds === undefined)
    return file.version === 1 && leaders === undefined && doubleKOs === undefined && validation === undefined
  const trials = (n - 1) * fightsPerPair
  return (
    file.version === 2 &&
    validConfirmations(file, n) &&
    Array.isArray(doubleKOs) &&
    doubleKOs.length === rows.length &&
    Array.isArray(leaders) &&
    leaders.length === rows.length &&
    leaders.every((pair, i) => {
      const [wins, draws] = rows[i]
      const both = doubleKOs[i]
      if (
        !Number.isSafeInteger(both) ||
        both < 0 ||
        both > draws ||
        !Array.isArray(pair) ||
        pair.length !== 2 ||
        !pair.every((v) => Number.isSafeInteger(v) && v >= 0)
      )
        return false
      const [won, tied] = pair
      const losses = trials - won - tied
      return won <= wins && tied <= draws && losses >= 0 && losses <= games - wins - draws
    }) &&
    // The top n builds played one another. Each duel awards one point in total.
    leaders.slice(0, n).reduce((sum, [won, tied]) => sum + 2 * won + tied, 0) === n * trials
  )
}

// Only the ten retained builds per hero leave the coordinator. Their scores
// cover the entire 20-build field that made the selection.
export function checkEndgame(index, file) {
  const { groups, rows, history } = file
  const n = groups?.length
  const perHero = seedCount * fightsPerPair
  const games = perHero * (n - 1)
  const points = (row) => 2 * row[0] + row[1]
  if (
    !endgameIndex(index) ||
    file.generation !== index.generation ||
    file.balance !== index.balance ||
    !Array.isArray(groups) ||
    n < 2 ||
    n > 512 ||
    new Set(groups.map((group) => group?.[0]?.player?.hero)).size !== n ||
    !groups.every(
      (group) =>
        Array.isArray(group) &&
        group.length === survivorCount &&
        group.every(
          ({ player, name }) =>
            typeof name === 'string' &&
            name.length > 0 &&
            name.length <= 120 &&
            typeof player?.hero === 'string' &&
            player.hero === group[0].player.hero &&
            player.level === 18 &&
            Array.isArray(player.items) &&
            player.items.length === 6 &&
            player.items.every((id) => typeof id === 'string' && id.length > 0) &&
            new Set(player.items).size === 6,
        ),
    ) ||
    !Array.isArray(rows) ||
    rows.length !== n * survivorCount ||
    !rows.every(
      (row, i) =>
        Array.isArray(row) &&
        row.length === n + 2 &&
        row.every((v) => Number.isSafeInteger(v) && v >= 0) &&
        row[0] + row[1] <= games &&
        row[2 + (i % n)] === 0 &&
        row.slice(2).every((value) => value <= 2 * perHero) &&
        row.slice(2).reduce((a, b) => a + b, 0) === points(row) &&
        (i < n || points(row) <= points(rows[i - n])),
    ) ||
    !Array.isArray(history) ||
    history.length !== index.generation + 1 ||
    !validStats(index, file, n, games) ||
    !history.every(
      ({ generation, improved }, i) =>
        generation === i && Number.isInteger(improved) && improved >= 0 && improved <= (i ? n : 0),
    )
  )
    throw new Error('Invalid endgame standings.')
  return file
}

async function verified(bytes, digest) {
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength > standingsLimit) return false
  const sha = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(sha, (v) => v.toString(16).padStart(2, '0')).join('') === digest
}

// The index is the only resource requested by the tab-return check.
// A single content-addressed file replaces the last generation on demand.
export async function openEndgame(balance, signal, cache = roundCache, onMismatch) {
  const download = (url) => {
    const timeout = AbortSignal.timeout(8000)
    return fetch(url, { cache: 'no-cache', signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
  }
  const current = await readIndex(download)
  signal?.throwIfAborted()
  if (current !== null && !endgameIndex(current)) return
  const saved = await cache('endgame').catch(() => undefined)
  const index = current ?? saved?.index
  if (!endgameIndex(index)) return
  if (index.balance !== balance) {
    onMismatch?.(index.balance)
    return
  }
  let bytes = saved?.bytes
  const digest = index.files.all
  const hit = await verified(bytes, digest)
  if (!hit) {
    if (!current) return
    const response = await download(`${roundsFolder}${digest}.bin`)
    const body = await readBody(response, standingsLimit)
    bytes = await body?.arrayBuffer()
    if (!(await verified(bytes, digest))) throw new Error('Endgame results failed verification.')
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  const blob = await bounded(stream, 2 * standingsLimit)
  if (!blob) throw new Error('Endgame standings too large.')
  const result = checkEndgame(index, JSON.parse(await blob.text()))
  signal?.throwIfAborted()
  if (!hit) await cache('endgame', { index, bytes }).catch(() => undefined)
  return result
}
