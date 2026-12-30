// The first two blocks add evolved builds. The last block continues the
// existing local schedule. Its builds must not change the frozen prefix.
export const sharedRounds = 40
export const evolvedThrough = 60
export const extensionDepths = [50, evolvedThrough, 61]

export function previousDepth(through) {
  const index = extensionDepths.indexOf(through)
  if (index >= 0) return index ? extensionDepths[index - 1] : sharedRounds
}

// Version 3 readers expect ten rounds per entry in extensions. Keep that
// list intact so older clients can still load all the evolved rounds.
export function sharedBlocks(index) {
  const digests = index.extensions ?? []
  const tail = index.continuation
  if (tail === undefined) return digests
  if (index.through !== evolvedThrough || tail?.through !== 61) return
  return [...digests, tail.digest]
}
