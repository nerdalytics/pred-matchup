import { player, roles } from './match-rules.js'

// Only the two positional minor groups belonging to the selected Eternal
// can pair. Keep this small list independent of roles, crests and augments.
function blessingPairs(db) {
  const pairs = []
  for (const eternal of db.eternals.keys()) {
    const [first, second] = db.blessings.eternals[eternal]?.minor ?? []
    for (const a of first ?? [])
      for (const b of second ?? []) pairs.push({ eternal, first: a.id, second: b.id })
  }
  return pairs
}

// Enumerate equipable final choices, including off-role builds. Keep this
// order stable for resumable indices. The hero's augment varies fastest.
export function loadouts(db, heroId) {
  const crests = db.crestPaths
    .flatMap((path) => path.finals)
    .filter((id) => db.items.get(id)?.tier === 'crest')
  const blessings = blessingPairs(db)
  const augments = db.heroes.has(heroId) ? (db.augments[heroId] ?? []).map((entry) => entry.id) : []
  const length = roles.length * crests.length * blessings.length * augments.length

  function at(index) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= length) return
    const augment = augments[index % augments.length]
    index = Math.floor(index / augments.length)
    const { eternal, first, second } = blessings[index % blessings.length]
    index = Math.floor(index / blessings.length)
    const crest = crests[index % crests.length]
    const role = roles[Math.floor(index / crests.length)]
    return { ...player(heroId), level: 18, role, crest, eternal, minors: [first, second], augment }
  }

  function indexOf(p) {
    if (p?.hero !== heroId) return -1
    const role = roles.indexOf(p.role)
    const crest = crests.indexOf(p.crest)
    const blessing = blessings.findIndex(
      (b) => b.eternal === p.eternal && b.first === p.minors?.[0] && b.second === p.minors?.[1],
    )
    const augment = augments.indexOf(p.augment)
    if (role < 0 || crest < 0 || blessing < 0 || augment < 0) return -1
    return ((role * crests.length + crest) * blessings.length + blessing) * augments.length + augment
  }

  return { length, at, indexOf }
}
