// The purchase-order update changes future candidates, not combat for an
// already chosen build. Only these immutable release bytes can cross it.
import { player } from '../match-rules.js'
import { sharedRounds } from '../tournament-depths.js'
import { previous, stacking } from '../tournament-update.js'

export const originalDigests = Object.freeze({
  40: 'fd79aa0857374c6de55e1d8419bcd36f2a5e694cd8640b5ce7c70ba05155ff40',
  50: 'fadedbe3b49797bfae7941c5399d87ab9158786387093f78fd114dc02b14f092',
  60: '25ff6bb241c5aa5a121d22400ba0c00ffb2043496025013e3260e95c5c4800f7',
})

export function originalRelease(file, key, depth, balance) {
  return (
    balance === stacking &&
    file.balance === previous &&
    Object.hasOwn(originalDigests, depth) &&
    originalDigests[depth] === key
  )
}

// Keep the exact original player and item order. The first nine profiles
// cannot be recovered by re-running today's purchase planner.
export function originalOpening(db, file) {
  return [...db.heroes.keys()].map((id, h) =>
    Array.from({ length: sharedRounds }, (_, r) => {
      const [hero, role, items, crest, eternal, minors, augment, name] = file.builds[r * db.heroes.size + h]
      if (hero !== id) throw new Error('Unexpected original tournament roster.')
      const p = { ...player(hero), level: 18, role, items, crest, eternal, minors, augment }
      // sharedUpdate compares the serialized browser save. The nine profiles
      // wrote the player first and the generated challengers wrote the name first.
      return r < 9 ? { player: p, name } : { name, player: p }
    }),
  )
}
