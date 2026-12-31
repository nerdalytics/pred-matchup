import { fightsPerPair } from './tournament-engine.js'
import { decodeScores, scoreByte } from './tournament-ranges.js'

// Keep the three draw bits. Of d draws, 0..d can be mutual eliminations.
// Each possible count has (7 - d) possible win counts. All 84 combinations
// fit in one byte, leaving 255 available for cache misses.
export function endgameByte(wins, draws, doubleKOs = 0) {
  if (!Number.isInteger(doubleKOs) || doubleKOs < 0 || doubleKOs > draws)
    throw new RangeError('Invalid mutual elimination count.')
  return scoreByte(wins, draws) + 8 * doubleKOs * (fightsPerPair + 1 - draws)
}

const scores = []
for (let draws = 0; draws <= fightsPerPair; draws++)
  for (let wins = 0; wins <= fightsPerPair - draws; wins++)
    for (let doubleKOs = 0; doubleKOs <= draws; doubleKOs++) {
      const losses = fightsPerPair - wins - draws
      const reverse = endgameByte(losses, draws, doubleKOs)
      scores[endgameByte(wins, draws, doubleKOs)] = Object.freeze({ wins, losses, draws, doubleKOs, reverse })
    }

export function endgameScore(byte) {
  const score = scores[byte]
  if (!score) throw new RangeError('Invalid endgame score.')
  return score
}

export function checkEndgameScores(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.some((byte) => !scores[byte]))
    throw new RangeError('Invalid endgame scores.')
  return bytes
}

export function decodeEndgameScores(text, count) {
  return decodeScores(text, count, checkEndgameScores)
}
