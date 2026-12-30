import { killBonuses, killInputs, maxKills, questProgress, xyrisFactor } from './kills.js'

const count = (p, id) => p.conditions?.[id] ?? 0
const hasMinor = (p, id) => p.minors?.includes(id)
const labels = {
  mantaSiege: ['Siege minions killed', 40],
  mantaLeaders: ['Camp leaders killed'],
  lanternWards: ['Ward kills', 15],
  lanternTakedowns: ['Takedowns with Lantern', 15],
  devourerUnits: ['Other units killed', 200],
  devourerLeaders: ['Camp leaders killed'],
  devourerHeroes: ['Hero kills', 30],
  overlord: ['Known stacks · 0 to calculate', 300],
  featherUnits: ['Other units killed', 200],
  featherSpecial: ['Siege minions and camp leaders killed'],
  featherHeroes: ['Hero kills', 30],
  growthUnits: ['Other minions and monsters killed'],
  growthLeaders: ['Camp leaders killed', 40],
  growthTakedowns: ['Takedowns with Orb', 15],
  unitKills: ['Unit kills', 500],
  takedowns: ['Takedowns', 30],
  riverBuffs: ['River buff kills', 30],
  forageKills: ['Minions and monsters killed', 500],
  fontUnits: ['Other units killed'],
  fontLeaders: ['Camp leaders killed', 30],
  potentUnits: ['Other units killed'],
  potentLeaders: ['Camp leaders killed', 30],
}
const hits = {
  'marksman-crest': 'Basic hits on heroes or monsters',
  'magician-crest': 'Ability hits on heroes or monsters',
  'rogue-crest': 'Ability hits on heroes or monsters',
  'occult-crest': 'Ability damage events on heroes or monsters',
}

// A refreshed heal might restore only part of its value. Record actual healing.
function caption(id, path) {
  if (!path) return labels[id]
  if (id.endsWith('Kills')) return ['Unit kills this stage']
  if (id.endsWith('Hits')) return [hits[path.start], 150]
  if (id.endsWith('Charges')) return ['Charges spent this stage', 10]
  return ['Health restored this stage', path.amount]
}

export function killGroups(db, p) {
  return killInputs(db, p).map(({ id, fields, path }) => ({
    id,
    name: id === 'match' ? 'Whole match' : db.items.get(id).name,
    fields: fields.map((id) => {
      const [name, range = 100] = caption(id, path)
      return { id, name, range, max: maxKills, kill: true }
    }),
  }))
}

function blessingNotes(p) {
  const n = count(p, 'unitKills')
  const notes = []
  if (p.eternal === 'xyris') {
    const pct = Number(((xyrisFactor(p) - 1) * 100).toFixed(1))
    notes.push(
      `Xyris +${pct}% damage · ${n >= 400 ? 'cap reached' : `next at ${10 * (Math.floor(n / 10) + 1)} kills`}`,
    )
    if (hasMinor(p, 'bone-collector'))
      notes.push(
        n >= 100
          ? 'Bone Collector +10% crit chance'
          : `Bone Collector · ${100 - n} kills to +10% crit chance`,
      )
  }
  if (hasMinor(p, 'bottomless-vial'))
    notes.push(`Bottomless Vial +${5 * count(p, 'riverBuffs')} magical power`)
  if (hasMinor(p, 'voracity')) notes.push(`Voracity +${n * 2} gold`)
  if (hasMinor(p, 'forage')) notes.push(`Forage +${3 * count(p, 'forageKills')} gold and XP`)
  return notes
}

export function killNotes(db, p, id) {
  const c = (key) => count(p, key)
  if (id === 'match') return blessingNotes(p)
  if (id === p.crest) {
    const q = questProgress(db, p)
    const head = q.estimated ? 'Estimated' : 'Recorded'
    const next = q.next ? db.items.get(q.next).name : 'Return to base to choose a final crest'
    const progress = `${head} ${q.value}/${q.goal} ${q.resource} · ${next}`
    return q.estimated
      ? [progress, 'Counts full restoration. Confirm the stage on the scoreboard.']
      : [progress]
  }
  if (id === 'orb-of-growth') {
    const xp = 6 * c('growthUnits') + 15 * c('growthLeaders') + 50 * c('growthTakedowns')
    return [`Inner Growth · ${Math.min(xp, 500)}/500 XP${xp >= 500 ? ' · Return to base to evolve' : ''}`]
  }
  if (id === 'lucky-feather')
    return [`Profiteer +${5 * c('featherUnits') + 15 * c('featherSpecial') + 40 * c('featherHeroes')} gold`]
  const b = killBonuses(p)
  if (id === 'manta-scythe')
    return [
      `Insatiable Harvest +${b.harvest} physical power`,
      'Include river, Gold, Cyan, Red and Blue buffs. Count Seedlings or Shaper only if you saw a stack.',
    ]
  if (id === 'luxforge-lantern') return [`Lumos +${b.lumos}/30 physical power`]
  if (id === 'overlord')
    return [
      `${c('overlord') ? 'Manual total overrides kills' : 'Devourer'} · ${b.stacks} stacks · +${b.health} health`,
    ]
  const magic = id === 'azure-core' || id === 'alchemical-rod'
  const gain = magic ? b.magic : b.physical
  const boost = magic ? '3% of bonus mana as magical power' : '2.5% of bonus mana as physical power'
  return [
    `${magic ? 'Font' : 'Potent Font'} +${gain}/400 mana · ${gain === 400 ? 'Active' : 'At 400, gain'} ${boost}`,
  ]
}
