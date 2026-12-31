// Permanent percent penetration on the item, before flat penetration.
// See data/targets.md for scope and exclusions.
const penetration = {
  magical: { caustica: 35, 'scalding-sceptre': 18 },
  physical: { demolisher: 25, 'the-perforator': 30, 'zealous-tomahawk': 18 },
}

export function armorEstimate(p, build, row) {
  if (
    !p.target ||
    !['physical', 'magical', 'true'].includes(row.kind) ||
    row.factors?.length > 1 ||
    (row.partial && row.start == null && !row.terms.length)
  )
    return null
  const armor = effectiveArmor(p, build, row.kind, row.slot, p.target.total)
  if (armor < 0) return null
  return { armor, ratio: 100 / (100 + armor) }
}

// Capture only the attacker's fixed loadout. Keep multipliers in the original
// order so rounding stays identical at damage and elimination thresholds.
function armorFactors(p, build, kind) {
  const factors = []
  const key = kind === 'physical' ? 'physicalArmor' : 'magicalArmor'
  for (const effect of build.effects) {
    if (effect.scope === 'target' && effect.stat === key) factors.push(effect.multiplier ?? 1)
  }
  const c = p.conditions ?? {}
  if (p.eternal === 'knell') factors.push(1 - (0.02 + 0.002 * p.level) * (c.rust ?? 0))
  if (kind === 'physical') {
    if (c.breach && p.minors?.includes('breach')) factors.push(0.65)
    if (c.intimidation && p.items.includes('citadel')) factors.push(0.8)
    if (c.corrode && p.items.some((id) => ['basilisk', 'ruthless-broadsword', 'viper'].includes(id)))
      factors.push(1 - 0.045 * c.corrode)
  } else if (c.magnify && p.items.includes('magnify')) factors.push(1 - 0.06 * c.magnify)
  for (const id of p.items) {
    const percent = penetration[kind][id]
    if (percent) factors.push(1 - percent / 100)
  }
  return factors
}

export function armorModifiers(p, build) {
  return { physical: armorFactors(p, build, 'physical'), magical: armorFactors(p, build, 'magical') }
}

// Target armor and flat penetration can change during combat (Endless Hunt).
export function penetratedArmor(p, build, kind, armor, modifiers) {
  const factors = modifiers?.[kind] ?? armorFactors(p, build, kind)
  for (const factor of factors) armor *= factor
  const flat = kind === 'physical' ? build.total.physicalPenetration : build.total.magicalPenetration
  return armor - ((flat ?? 0) + (build.total.hybridPenetration ?? 0))
}

export function effectiveArmor(p, build, kind, slot, total) {
  if (kind === 'true' || (p.hero === 'murdock' && slot === 'ultimate')) return 0
  return penetratedArmor(p, build, kind, total[`${kind}Armor`])
}
