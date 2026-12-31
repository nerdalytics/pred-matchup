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

// Consort and Guardian both earn gold from charges spent near an ally.
// Tournament eligibility depends on the selected role, even for off-role heroes.
export function crestChoices(db, role) {
  if (!roles.includes(role)) return []
  return db.crestPaths
    .filter((path) => role === 'Support' || path.resource !== 'gold')
    .flatMap((path) => path.finals)
    .filter((id) => db.items.get(id)?.tier === 'crest')
}

// Index legal (role, crest) pairs together because the roles have different
// numbers of choices. The hero's augment varies fastest.
export function loadouts(db, heroId, fixedRole) {
  const choices = (fixedRole === undefined ? roles : [fixedRole]).flatMap((role) =>
    crestChoices(db, role).map((crest) => ({ role, crest })),
  )
  const blessings = blessingPairs(db)
  const augments = db.heroes.has(heroId) ? (db.augments[heroId] ?? []).map((entry) => entry.id) : []
  const length = choices.length * blessings.length * augments.length

  function at(index) {
    if (!Number.isSafeInteger(index) || index < 0 || index >= length) return
    const augment = augments[index % augments.length]
    index = Math.floor(index / augments.length)
    const { eternal, first, second } = blessings[index % blessings.length]
    index = Math.floor(index / blessings.length)
    const { role, crest } = choices[index]
    return { ...player(heroId), level: 18, role, crest, eternal, minors: [first, second], augment }
  }

  function indexOf(p) {
    if (p?.hero !== heroId) return -1
    const choice = choices.findIndex((c) => c.role === p.role && c.crest === p.crest)
    const blessing = blessings.findIndex(
      (b) => b.eternal === p.eternal && b.first === p.minors?.[0] && b.second === p.minors?.[1],
    )
    const augment = augments.indexOf(p.augment)
    if (choice < 0 || blessing < 0 || augment < 0) return -1
    return (choice * blessings.length + blessing) * augments.length + augment
  }

  return { length, at, indexOf }
}
