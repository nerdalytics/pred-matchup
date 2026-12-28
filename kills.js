// Item inputs cover only kills while that passive was owned. Lifetime kills
// govern blessings. Creep score is deliberately absent from both formulas.
const count = (p, id) => p.conditions?.[id] ?? 0
const owns = (p, id) => p.items.includes(id)
const hasMinor = (p, id) => p.minors?.includes(id)
const font = (p) => owns(p, 'alchemical-rod') || owns(p, 'azure-core')
const potent = (p) => owns(p, 'soul-chalice') || owns(p, 'resolution')

export function xyrisFactor(p) {
  return p.eternal === 'xyris' ? 1.03 + 0.004 * Math.floor(Math.min(400, count(p, 'unitKills')) / 10) : 1
}

function fontMana(p, key) {
  return Math.min(400, 4 * count(p, `${key}Units`) + 15 * count(p, `${key}Leaders`))
}

// Single source for the shop preview, scoreboard, target and fight model.
export function killBonuses(p) {
  const c = (id) => count(p, id)
  const harvest = owns(p, 'manta-scythe') ? 0.5 * (c('mantaSiege') + c('mantaLeaders')) : 0
  const lumos = owns(p, 'luxforge-lantern')
    ? Math.min(30, 2 * (c('lanternWards') + c('lanternTakedowns')))
    : 0
  // Existing shared links may already include a confirmed stack total.
  const stacks = owns(p, 'overlord')
    ? c('overlord') || c('devourerUnits') + 3 * c('devourerLeaders') + 5 * c('devourerHeroes')
    : 0
  const health = stacks + (stacks >= 100 ? 125 : 0)
  const magic = font(p) ? fontMana(p, 'font') : 0
  const physical = potent(p) ? fontMana(p, 'potent') : 0
  return { harvest, lumos, stacks, health, magic, physical }
}

// Stable IDs group components with their upgrades across recipe assembly.
// The slider covers common values. Exact entries can exceed that window.
const field = (id, name, range = 100, max = 100000) => ({ id, name, range, max, kill: true })

const families = {
  'manta-scythe': [
    field('mantaSiege', 'Siege minions killed', 40),
    field('mantaLeaders', 'Camp leaders killed'),
  ],
  'luxforge-lantern': [
    field('lanternWards', 'Ward kills', 15),
    field('lanternTakedowns', 'Takedowns with Lantern', 15),
  ],
  overlord: [
    field('devourerUnits', 'Other units killed', 200),
    field('devourerLeaders', 'Camp leaders killed'),
    field('devourerHeroes', 'Hero kills', 30),
    field('overlord', 'Known stacks · 0 to calculate', 300),
  ],
  'lucky-feather': [
    field('featherUnits', 'Other units killed', 200),
    field('featherSpecial', 'Siege minions and camp leaders killed'),
    field('featherHeroes', 'Hero kills', 30),
  ],
  'orb-of-growth': [
    field('growthUnits', 'Other minions and monsters killed'),
    field('growthLeaders', 'Camp leaders killed', 40),
    field('growthTakedowns', 'Takedowns with Orb', 15),
  ],
}
const fonts = (key) => [
  field(`${key}Units`, 'Other units killed'),
  field(`${key}Leaders`, 'Camp leaders killed', 30),
]
const stageRules = {
  'marksman-crest': [3, 1, 'Basic hits on heroes or monsters'],
  'magician-crest': [5, 4, 'Ability hits on heroes or monsters'],
  'rogue-crest': [4, 3, 'Ability hits on heroes or monsters'],
  'occult-crest': [4, 3, 'Ability damage events on heroes or monsters'],
}

function stage(db, p) {
  return db.crestPaths?.find((row) => row.start === p.crest || row.middle === p.crest)
}

function questFields(path, crest) {
  const rule = stageRules[path.start]
  if (rule) return [field(`${crest}Kills`, 'Unit kills this stage', 100), field(`${crest}Hits`, rule[2], 150)]
  // A refresh of a 10s heal need not restore its full amount. Count actual
  // restoration, not the number of times a heal could have been applied.
  return path.resource === 'gold'
    ? [field(`${crest}Charges`, 'Charges spent this stage', 10)]
    : [field(`${crest}Restored`, 'Health restored this stage', path.amount)]
}

export function killGroups(db, p) {
  const fields = [field('unitKills', 'Unit kills', 500), field('takedowns', 'Takedowns', 30)]
  if (hasMinor(p, 'bottomless-vial')) fields.push(field('riverBuffs', 'River buff kills', 30))
  if (hasMinor(p, 'forage')) fields.push(field('forageKills', 'Minions and monsters killed', 500))
  const groups = [{ id: 'match', name: 'Whole match', fields }]
  const path = stage(db, p)
  const add = (id, groupFields) => groups.push({ id, name: db.items.get(id).name, fields: groupFields })
  if (path) add(p.crest, questFields(path, p.crest))
  for (const [id, gearFields] of Object.entries(families)) if (owns(p, id)) add(id, gearFields)
  if (font(p)) add(owns(p, 'azure-core') ? 'azure-core' : 'alchemical-rod', fonts('font'))
  if (potent(p)) add(owns(p, 'resolution') ? 'resolution' : 'soul-chalice', fonts('potent'))
  return groups
}

export function questCredit(path, { kills = 0, hits = 0, charges = 0, restored = 0 }) {
  const rule = stageRules[path.start]
  if (rule) return kills * rule[0] + hits * rule[1]
  return path.resource === 'gold' ? charges * 15 : restored
}

export function questProgress(db, p) {
  const path = stage(db, p)
  if (!path) return
  const c = (suffix) => count(p, p.crest + suffix)
  const value = questCredit(path, {
    kills: c('Kills'),
    hits: c('Hits'),
    charges: c('Charges'),
    restored: c('Restored'),
  })
  return {
    value: Math.min(value, path.amount),
    goal: path.amount,
    resource: path.resource,
    estimated: !!stageRules[path.start],
    next: path.start === p.crest ? db.items.get(path.middle).name : 'Return to base to choose a final crest',
  }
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
    const progress = `${head} ${q.value}/${q.goal} ${q.resource} · ${q.next}`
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
