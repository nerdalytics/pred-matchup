package duels

itemCrit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, rolled: f64) -> bool {
	if a.envyUntil > t {
		a.envyUntil = 0
		if a.hushReady <= t && !(immune(w, b, t)) && b.stasis == 0 {
			b.silenceUntil = max(t + f64(0.8), b.silenceUntil)
			interrupt(w, b, a, t)
			a.hushReady = t + 60
		}
		return true
	}
	return rolled != 0
}

itemArmor :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, kind: f64, initial_n: f64, slot: f64, critical: f64, neutral: f64) -> f64 {
	n := initial_n
	if kind == PHYSICAL {
		if b.has_citadel != 0 && nearby(w, b, a, 550) {
			n += 5
		}
		n += 4 * b.stoneSkin
		if b.virulentUntil > t {
			n -= 3 * b.virulent
		}
		if a.has_citadel != 0 && (nearby(w, b, a, 550) || neutral == 0 && nearby(w, a, b, 550)) {
			n *= f64(0.8)
		}
		if (slot == BASIC || critical != 0) && a.has_demolisher != 0 {
			n -= f64(0.3) * max(0, n - b.basePhysical)
		}
		if neutral == 0 {
			n -= 2 * (a.spliceUntil > t ? a.splice : 0) + (a.echoPenUntil > t ? 8 : 0)
		}
	} else {
		if b.celestiteUntil > t {
			n += 5 * b.celestite
		}
		if b.has_mistmeadow_buckler != 0 && b.bark >= 100 {
			n += 15
		}
	}
	if b.has_aegis_of_agawar != 0 {
		n *= (b.hp < f64(0.4) * b.maxHp ? f64(1.2) : f64(1.1)) / f64(1.1)
	}
	if b.vanityUntil > t {
		n *= 1 + f64(0.005) * b.vanity + (b.vanity == 10 ? f64(0.12) : 0)
	}
	if b.has_transference != 0 && shieldAmount(w, b, t) > 0 {
		n *= f64(1.1)
	}
	return max(0, n)
}

itemImpact :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, kind: f64, slot: f64, initial_n: f64, critical: f64) -> f64 {
	n := initial_n
	blockedValue, skill: f64
	if kind == TRUE_DAMAGE {
		return n
	}
	skill = (slot < BASIC ? 1.0 : 0.0)
	if a.spearUntil > t {
		n *= f64(1.1)
	}
	if a.camoBoost > t {
		n *= f64(1.08)
	}
	if a.debilitatedUntil > t {
		n *= 1 - f64(0.025) * a.debilitated
	}
	if a.interstellarUntil > t {
		n *= 1 + f64(0.02) * a.interstellar
	}
	if b.hexUntil > t {
		n *= f64(1.05)
	}
	if a.has_manta_scythe != 0 && gap(w, a, b) <= 2500 {
		n *= f64(1.08)
	}
	if kind != PHYSICAL {
		if a.fiendUntil > t {
			n *= 1 + f64(0.02) * a.fiend
		}
		if b.matrixAura != 0 {
			n *= f64(1.1)
		}
	}
	if skill != 0 {
		if a.battlebornUntil > t {
			n *= 1 + f64(0.0125) * a.battleborn
		}
		if a.has_nuclear_rounds != 0 {
			n *= f64(1.1) + min(100, critPoints(w, a, t)) / 1000
		}
		if kind == MAGICAL {
			if a.has_claw_of_hermes != 0 && b.maxMana != 0 {
				n *= 1 + f64(0.12) * (1 - b.mana / b.maxMana)
			}
			if a.has_caustica != 0 && b.hp > b.maxHp * f64(0.5) {
				n *= 1 + f64(0.002) * max(0, b.magical - b.baseMagical)
			}
			if a.has_wraith_leggings != 0 && b.hp < b.maxHp * f64(0.4) {
				n *= f64(1.12)
			}
		}
		if a.has_soulbinder != 0 && gap(w, a, b) >= 1450 {
			n *= f64(1.08)
		}
		if a.has_tainted_trident != 0 && b.blight > t {
			n *= f64(1.03) + f64(0.0006) * a.penetration
		}
	}
	if a.has_viper != 0 && b.corrodeUntil > t && b.corrode >= 6 && (skill != 0 || slot == BASIC) {
		n *= f64(1.1)
	}
	if b.giantUntil > t {
		n *= f64(0.92)
	}
	if b.has_tainted_bastion != 0 {
		n *= a.blight > t ? f64(0.93) : f64(0.965)
	}
	if b.melee != 0 && b.has_onixian_quiver != 0 {
		n *= 1 - f64(0.01) * floor(10 * (1 - fraction(w, b)))
	}
	if critical != 0 && b.has_wardens_faith != 0 {
		n *= f64(0.8)
	}
	if slot == BASIC && b.has_hexbound_bracers != 0 {
		n = max(0, n - 8 - 18)
	}
	if kind == PHYSICAL {
		if b.has_stonewall != 0 {
			n *= max(0, f64(0.95) - f64(0.0005) * max(0, b.physical - b.basePhysical))
		}
	} else {
		if b.has_devotion != 0 && n > 150 {
			n *= f64(0.85)
		}
		if b.has_dread != 0 {
			if b.dreadReady <= t {
				b.dreadUntil = t + 3
			}
			if b.dreadUntil > t {
				n *= f64(0.75)
			}
		}
		if b.has_mistmeadow_buckler != 0 {
			blockedValue = min(b.bark, n * f64(0.5))
			n -= blockedValue
			b.bark -= blockedValue
		}
	}
	if b.has_dread != 0 {
		b.dreadReady = t + 15
	}
	return max(0, n)
}

itemSpeed :: proc "contextless" (w: ^World, a: ^Actor, t: f64, initial_n: f64) -> f64 {
	n := initial_n
	if a.crusaderUntil > t {
		n += a.crusader * 30
	}
	if a.has_marshal != 0 {
		n += 15
	}
	if a.stifledUntil > t {
		n -= a.stifled * f64(3.5)
	}
	if a.has_cursed_scroll != 0 {
		n += f64(1.5) * floor((a.maxHp - a.hp) / 100)
	}
	if a.duplicateUntil > t && a.duplicates > 0 {
		n += f64(0.3) * (a.attackSpeed + n)
	}
	return max(n, 1 - a.attackSpeed)
}

itemMovement :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	bonus: f64
	bonus = 0
	if a.itemCombat == 0 && (a.has_gaussian_greaves != 0 || a.has_galaxy_greaves != 0 ||
		a.has_luxforge_lantern != 0) {
		bonus += f64(0.07)
	}
	if a.tremor > 0 {
		bonus += f64(0.4) * a.tremor / a.speed
	}
	if a.windUntil > t {
		bonus += f64(0.08)
	}
	if a.demonicUntil > t {
		bonus += f64(0.2)
	}
	if a.erosionUntil > t {
		bonus += f64(0.08)
	}
	if a.stackUntil > t && a.dust >= 5 {
		bonus += f64(0.12)
	}
	if a.tyrantUntil > t {
		bonus += f64(0.3) * max(0, (a.tyrantUntil - t - 4) / 4)
	}
	if a.celestiteUntil > t && a.celestite == 5 {
		bonus += f64(0.12)
	}
	if a.has_transference != 0 && shieldAmount(w, a, t) > 0 {
		bonus += f64(0.08)
	}
	if a.charmed != 0 {
		bonus -= f64(0.12)
	}
	if a.spliceUntil > t {
		bonus += f64(0.02) * a.splice
	}
	if a.swell != 0 {
		bonus += a.swell * f64(3.5) / a.speed
	}
	return 1 + bonus
}
