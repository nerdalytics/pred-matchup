// Permanent percent penetration on the item, before flat penetration.
// See data/targets.md for scope and exclusions.
const penetration = {
  magical:{caustica:35,'scalding-sceptre':18},
  physical:{demolisher:25,'the-perforator':30,'zealous-tomahawk':18}
}

export function armorEstimate(p,build,row) {
  if (!p.target || !['physical','magical','true'].includes(row.kind) ||
     row.factors?.length > 1 || (row.partial && row.start == null && !row.terms.length)) return null
  const armor=effectiveArmor(p,build,row.kind,row.slot,p.target.total)
  if (armor<0) return null
  return {armor,ratio:100/(100+armor)}
}

export function effectiveArmor(p,build,kind,slot,total) {
  if (kind==='true' || (p.hero==='murdock' && slot==='ultimate')) return 0
  const key = `${kind}Armor`
  let armor=total[key]
  for (const effect of build.effects) {
    if (effect.scope==='target' && effect.stat===key) armor *= effect.multiplier ?? 1
  }
  const c=p.conditions ?? {}
  if (p.eternal==='knell') armor *= 1-(.02+.002*p.level)*(c.rust??0)
  if (kind==='physical') {
    if (p.minors?.includes('breach') && c.breach) armor *= .65
    if (p.items.includes('citadel') && c.intimidation) armor *= .8
    if (p.items.some(id=>['basilisk','ruthless-broadsword','viper'].includes(id))) armor *= 1-.045*(c.corrode??0)
  } else if (p.items.includes('magnify')) armor *= 1-.06*(c.magnify??0)
  for (const id of p.items) armor *= 1 - (penetration[kind][id] ?? 0)/100
  armor -= (build.total[`${kind}Penetration`] ?? 0) + (build.total.hybridPenetration ?? 0)
  return armor
}
