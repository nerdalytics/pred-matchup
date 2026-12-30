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

// Components and upgrades share condition IDs. The editor supplies labels and
// slider ranges independently of the values that the simulator can retain.
const families = {
  'manta-scythe': ['mantaSiege', 'mantaLeaders'],
  'luxforge-lantern': ['lanternWards', 'lanternTakedowns'],
  overlord: ['devourerUnits', 'devourerLeaders', 'devourerHeroes', 'overlord'],
  'lucky-feather': ['featherUnits', 'featherSpecial', 'featherHeroes'],
  'orb-of-growth': ['growthUnits', 'growthLeaders', 'growthTakedowns'],
}
const stageRules = {
  'marksman-crest': [3, 1],
  'magician-crest': [5, 4],
  'rogue-crest': [4, 3],
  'occult-crest': [4, 3],
}

function stage(db, p) {
  return db.crestPaths?.find((row) => row.start === p.crest || row.middle === p.crest)
}

export function killInputs(db, p) {
  const match = ['unitKills', 'takedowns']
  if (hasMinor(p, 'bottomless-vial')) match.push('riverBuffs')
  if (hasMinor(p, 'forage')) match.push('forageKills')
  const groups = [{ id: 'match', fields: match }]
  const path = stage(db, p)
  if (path) {
    const suffixes = stageRules[path.start]
      ? ['Kills', 'Hits']
      : [path.resource === 'gold' ? 'Charges' : 'Restored']
    groups.push({ id: p.crest, path, fields: suffixes.map((suffix) => p.crest + suffix) })
  }
  for (const [id, fields] of Object.entries(families)) if (owns(p, id)) groups.push({ id, fields })
  if (font(p))
    groups.push({
      id: owns(p, 'azure-core') ? 'azure-core' : 'alchemical-rod',
      fields: ['fontUnits', 'fontLeaders'],
    })
  if (potent(p))
    groups.push({
      id: owns(p, 'resolution') ? 'resolution' : 'soul-chalice',
      fields: ['potentUnits', 'potentLeaders'],
    })
  return groups
}

export const maxKills = 100000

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
    next: path.start === p.crest ? path.middle : undefined,
  }
}
