// Each extension freezes ten challengers per hero from the preceding scores.
export const sharedRounds = 40
export const sharedSeconds = 20
export const evolvedThrough = 200
export const extensionDepths = Array.from(
  { length: (evolvedThrough - sharedRounds) / 10 },
  (_, i) => sharedRounds + (i + 1) * 10,
)

// The 57-hero release at round 200 holds 63,840,000 one-byte scores.
// Only coordinators need the full base64 file. Browser imports and the
// active log have their own smaller limits.
export const releaseLimits = { maxPairs: 64_000_000, maxBuilds: 12000, maxBytes: 128 * 1024 * 1024 }

// Round 191–200 alone adds 6,224,400 scores before base64 and standings.
// Keep the original bounds on the base and first six extensions.
export const blockLimit = (depth) => (depth > 100 ? 6 : 4) * 1024 * 1024

export function previousDepth(through) {
  const index = extensionDepths.indexOf(through)
  if (index >= 0) return index ? extensionDepths[index - 1] : sharedRounds
}

// Older snapshots can include a shuffled round 61 after two generations.
// It belongs to the archive only. Resume at the last evolved round.
export function sharedBlocks(index) {
  const digests = index.extensions ?? []
  const tail = index.continuation
  if (tail !== undefined && (index.through !== 60 || tail?.through !== 61)) return
  return digests
}
