import { endgameScore } from '../endgame-scores.js'

const pairsPerJob = 60_000

// Keep contiguous score ranges so the merger and the projection cache see
// the normal pairing order. Only a cache miss consumes a share of the work.
export function endgamePartitions(start, end, reuse) {
  const size = end - start
  if (size < 1 || size > 256 * pairsPerJob) throw new Error('Invalid endgame partition count.')
  let simulated = size
  if (reuse) {
    if (reuse.length !== size) throw new Error('Invalid previous balance scores.')
    for (const byte of reuse) {
      if (byte === 255) continue
      endgameScore(byte)
      simulated--
    }
  }

  // Keep one output block even for an entirely cached field. Include any
  // run of trailing cache hits in the final block.
  const count = Math.max(1, Math.ceil(simulated / pairsPerJob))
  const boundaries = [start]
  let assigned = 0
  let offset = 0
  for (let part = 1; part < count; part++) {
    const target = Math.floor((simulated * part) / count)
    if (reuse) {
      while (assigned < target) {
        if (reuse[offset] === 255) assigned++
        offset++
      }
    } else offset = target
    boundaries.push(start + offset)
  }
  boundaries.push(end)
  return { boundaries, simulated }
}
