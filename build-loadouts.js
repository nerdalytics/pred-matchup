import { isCandidate } from './advice.js'
import { buildAlternatives, planBuild } from './build-plan.js'

const crestId = (plan) => plan.futureCrest?.id ?? plan.player.crest
const blessingIds = (plan) => plan.player.minors.join(',')
const augmentId = (plan) => plan.player.augment
const eternalId = (plan) => plan.player.eternal

export const loadoutFields = {
  eternal: eternalId,
  blessings: blessingIds,
  augment: augmentId,
  crest: crestId,
}

export function loadoutCounts(rows) {
  return Object.fromEntries(
    Object.entries(loadoutFields).map(([field, read]) => [
      field,
      new Set(rows.map(({ plan }) => read(plan))).size,
    ]),
  )
}

// A loadout can move to another set of items only if the new augment
// still enables those purchases. Never replace a recorded item.
function combine(db, saved, gear, faith, skill, path) {
  const player = {
    ...gear.player,
    eternal: faith.player.eternal,
    minors: faith.player.minors.slice(),
    augment: skill.player.augment,
    crest: path.player.crest,
  }
  if (
    player.augment !== gear.player.augment &&
    player.items.some(
      (id, i) =>
        id &&
        !saved.items[i] &&
        !isCandidate(db, { ...player, items: player.items.with(i, '') }, db.items.get(id)),
    )
  )
    return
  const reasons = { ...gear.reasons }
  for (const [key, source] of Object.entries({
    eternal: faith,
    first: faith,
    second: faith,
    augment: skill,
    crest: path,
  })) {
    if (source.reasons[key]) reasons[key] = source.reasons[key]
  }
  return { ...gear, player, reasons, futureCrest: path.futureCrest }
}

// Compare both blessing slots together, even if neither change on its own
// won the first screen. Always take both groups from the same Eternal.
function blessings(db, saved, plan) {
  const { player } = plan
  const groups = db.blessings.eternals[player.eternal].minor.map((rows, i) =>
    rows.filter((entry) => !saved.minors[i] || entry.id === saved.minors[i]),
  )
  const variants = []
  for (const first of groups[0]) {
    for (const second of groups[1]) {
      const reasons = { ...plan.reasons }
      if (!saved.minors[0]) reasons.first = first.text
      if (!saved.minors[1]) reasons.second = second.text
      variants.push({ ...plan, player: { ...player, minors: [first.id, second.id] }, reasons })
    }
  }
  return variants
}

function distinct(rows, field) {
  const choices = new Map()
  for (const { plan } of rows) {
    const id = field(plan)
    if (!choices.has(id)) choices.set(id, plan)
    if (choices.size === 2) break
  }
  return [...choices.values()]
}

// Compare each relevant option against one inventory. Cross the leading two
// choices per axis on that same gear, then try the resulting loadouts on
// other inventories. All ranking comes from the same matched fight screen.
export function refineLoadouts(db, match, seat, gear, probe, rank, progress) {
  const saved = match.players[seat]
  const [base] = gear
  const options = buildAlternatives(db, match, seat, base.player, base.futureCrest)
  const axes = { augment: [probe(base)], eternal: [probe(base)], crest: [probe(base)] }
  for (const [index, variant] of options.entries()) {
    const row = probe({
      ...base,
      player: variant.player,
      reasons: { ...base.reasons, ...variant.reasons },
      futureCrest: variant.futureCrest ?? base.futureCrest,
    })
    if (variant.key === 'futureCrest') axes.crest.push(row)
    else (axes[variant.key] ?? axes.eternal).push(row)
    progress(((index + 1) / options.length) * 0.6)
  }
  const paths = distinct(axes.crest.sort(rank), crestId)
  const skills = distinct(axes.augment.sort(rank), augmentId)
  const finalists = []
  for (const [index, faith] of distinct(axes.eternal.sort(rank), eternalId).entries()) {
    progress(0.6 + index * 0.15)
    const best = blessings(db, saved, faith)
      .map((option) => probe(option))
      .sort(rank)[0].plan
    for (const skill of skills) {
      for (const path of paths) {
        const joint = combine(db, saved, base, best, skill, path)
        if (joint) finalists.push(probe(joint))
      }
    }
  }
  progress(0.9)
  finalists.sort(rank)
  for (const other of gear.slice(1)) {
    for (const { plan } of finalists.slice(0, 2)) {
      const variant = combine(db, saved, other, plan, plan, plan)
      if (variant) probe(variant)
    }
  }

  // Reverse the dependency as well. A new augment can enable items the
  // starting kit could never buy. Refill only unobserved purchases.
  if (!saved.items.includes('')) return
  const rebuild = (draft) => {
    const player = { ...draft.player, items: saved.items.slice() }
    const revised = planBuild(db, { ...match, players: match.players.with(seat, player) }, seat, draft.goal)
    probe({ ...draft, player: revised.player, reasons: { ...draft.reasons, ...revised.reasons } })
  }
  const best = finalists[0]?.plan
  if (best && Object.values(loadoutFields).some((read) => read(best) !== read(base))) rebuild(best)
  // An incompatible augment may have been filtered out of the fixed-gear
  // sweep. It still gets a chance with a compatible set of purchases.
  if (!saved.augment) {
    for (const entry of db.augments[saved.hero]) {
      if (axes.augment.some(({ plan }) => plan.player.augment === entry.id)) continue
      rebuild({
        ...base,
        player: { ...base.player, augment: entry.id },
        reasons: { ...base.reasons, augment: entry.text },
      })
    }
  }
}
