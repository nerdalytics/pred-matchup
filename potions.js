// A potion has its own slot. A stored purchase can be inactive after a lane swap.
export const potionChoices = {
  refillable: 'Refillable ×2',
  'refillable-1': 'Refillable ×1',
  divine: 'Divine ×2',
  'divine-1': 'Divine ×1',
  none: 'No charges',
}

export const potionDuration = 15

// Patch 1.19.1 gives endpoints. Interpolate the two middle tiers at the
// documented level 6/11/16 breakpoints. See data/potions.md.
export function potionAmounts(level, divine) {
  const tier = Math.floor((level - 1) / 5)
  return {
    health: (divine ? 150 : 120) + (110 * tier) / 3,
    mana: divine ? 70 + (50 * tier) / 3 : 0,
  }
}

function chargesFor({ role, level, potion = 'refillable' }) {
  if (!role || role === 'Jungle' || potion === 'none') return null
  const divine = potion.startsWith('divine')
  return {
    ...potionAmounts(level, divine),
    name: divine ? 'Divine Potion' : 'Refillable Potion',
    charges: potion.endsWith('-1') ? 1 : 2,
    until: 0,
  }
}

// Only the trial actor spends charges. Never consume a second one over an active dose.
export function potionTick(a, t, dt, heal) {
  if (a.hp <= 0) return
  if (a.potion === undefined) a.potion = chargesFor(a.p)
  const dose = a.potion
  if (!dose) return
  const maxMana = a.stats.mana ?? 0
  if (t >= dose.until) {
    if (!dose.charges || a.ccUntil > t || a.silenceUntil > t || a.buff.stasis) return
    // Use early enough to matter under pressure. Divine can also pay for a later cast.
    if (a.max - a.hp < dose.health / 2 && !(dose.mana && maxMana - a.mana >= dose.mana)) return
    dose.charges--
    dose.until = t + potionDuration
    a.interactions?.add(dose.name)
  }
  const fraction = Math.min(dt, dose.until - t) / potionDuration
  heal(a, dose.health * fraction, t)
  if (dose.mana) a.mana = Math.min(maxMana, a.mana + dose.mana * fraction)
}
