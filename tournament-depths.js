// Each extension freezes ten challengers per hero from the preceding scores.
export const sharedRounds = 40
export const sharedSeconds = 20
export const evolvedThrough = 100
export const extensionDepths = [50, 60, 70, 80, 90, evolvedThrough]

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
