package duels

mana :: proc "contextless" (w: ^World, a: ^Actor, n: f64) {
	if a.maxMana != 0 {
		a.mana += min(max(0, a.maxMana - a.mana), n)
	}
}

blessAid :: proc "contextless" (w: ^World, a: ^Actor, t: f64, source: f64) -> f64 {
	if source != 0 && a.eternal == id_exarch && a.hp > 0 {
		a.exarchUntil = t + 4
	}
	return a.minor_preservation != 0 ? f64(1.1) : 1
}

blessDash :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if a.minor_wind_rider != 0 {
		a.windUntil = t + 4
	}
	if b.minor_inescapable != 0 && nearby(w, a, b, 800) && a.immuneUntil <= t {
		a.inescapableUntil = t + f64(1.75)
	}
}

blessCast :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, s: f64, t: f64) {
	diffusion: f64
	if a.type[int(s)] == id_MOBILITY {
		blessDash(w, a, b, t)
	}
	if a.minor_rite != 0 {
		a.hp = max(1, a.hp - 50)
	}
	if a.minor_revelation != 0 {
		refund(w, a, t, 0, f64(0.3))
	}
	if a.minor_harmonic_currents != 0 {
		a.harmonicUntil = t + 3
		a.harmonicHp = f64(0.025) * (a.maxHp - a.hp) / 3
		a.harmonicMp = f64(0.025) * max(0, a.maxMana - a.mana) / 3
	}
	if a.minor_memory_leak != 0 && a.cost[int(s)] != 0 && a.maxMana != 0 {
		a.manaCharges = min(400, (a.manaCharges != 0 ? a.manaCharges : a.cond_manaCharges) + a.cost[int(s)] * f64(0.04))
	}
	if a.eternal == id_pilow {
		diffusion = a.minor_diffusion
		if nearby(w, a, b, diffusion != 0 ? 975 : 650) {
			b.pilow = b.pilowUntil > t ? min(3, b.pilow + 1) : 1
			b.pilowUntil = t + (diffusion != 0 ? 5 : f64(3.5))
		}
	}
	if f64(i64(s) % i64(4)) != ULTIMATE {
		return
	}
	if a.minor_peal != 0 && a.pealReady <= t {
		a.pealReady = t + 20
		a.pealUntil = t + 4
	}
	if a.minor_phylactery != 0 && a.phylacteryReady <= t {
		a.phylacteryReady = t + 20
		a.phylacteryUntil = t + 4
		protect(w, a, f64(0.12) * a.maxMana, t + 4, t)
	}
	if a.minor_rallying_roar != 0 && a.roarReady <= t {
		a.roarReady = t + 20
		a.roarUntil = t + 4
	}
}

blessSpell :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, first: f64) {
	stolen: f64
	if a.minor_sacrifice != 0 {
		a.sacrificeUntil = t + 5
		a.sacrificeMp = f64(0.03) * max(0, a.maxMana - a.mana) / 5
	}
	if a.minor_flawless != 0 && first != 0 {
		heal(w, a, 8 + f64(0.1) * a.ap, t, 1)
	}
	if a.minor_mana_siphon != 0 && b.maxMana != 0 && a.maxMana != 0 {
		stolen = min(b.mana, 10 + f64(0.01) * b.maxMana)
		b.mana -= stolen
		mana(w, a, stolen)
	}
}

blessRust :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	prev: f64
	if a.eternal == id_knell {
		prev = b.rustUntil > t ? b.rustStacks : 0
		b.rustStacks = a.pealUntil > t ? 4 : min(4, prev + 1)
		b.rust = b.rustStacks * (f64(0.02) + f64(0.002) * 18)
		b.rustUntil = t + 4
		a.rusted = 1
	}
}

frequency :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) -> f64 {
	return a.rusted != 0 && a.minor_frequency != 0 && b.hp != 0 && b.rustUntil > t ? b.rustStacks : 0
}

blessBasic :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, raw: f64, on: f64, attack: f64) {
	n, prev: f64
	if a.exarchUntil > t {
		hit(w, a, b, f64(0.1) * raw * on, MAGICAL, t)
	}
	if a.minor_tri_core != 0 {
		hit(w, a, b, f64(0.05) * raw * on, 1 + floor(rand(w) * 3), t)
	}
	if a.minor_hellfire_strikes != 0 {
		hit(w, a, b, 24 * on, TRUE_DAMAGE, t)
	}
	if attack != 0 && a.minor_the_maw != 0 && fraction(w, b) < f64(0.45) {
		hit(w, a, b, raw * f64(0.1) * attack, TRUE_DAMAGE, t)
	}
	if a.minor_savage_strikes != 0 {
		prev = a.savageUntil > t ? a.savage : 0
		n = (f64(1.5) + f64(0.4) * 17) * (1 + prev)
		heal(w, a, hit(w, a, b, n * on, PHYSICAL, t), t)
		if attack != 0 {
			a.savage = min(3, prev + 1)
			a.savageUntil = t + 3
		}
	}
	if attack != 0 && a.minor_fervour != 0 {
		heal(w, a, (11 + f64(0.05) * a.ap) * attack, t, 1)
	}
	if a.minor_taproot != 0 {
		heal(w, a, (1 + f64(0.06) * max(0, a.ad - a.basePower)) * on, t)
	}
	if a.minor_dryads_boon != 0 {
		refund(w, a, t, 0, f64(0.15) * on)
	}
	if attack == 0 {
		return
	}
	if a.minor_icy_touch != 0 {
		b.icy = b.icyUntil > t ? min(4, b.icy + 1) : 1
		b.icyUntil = t + 3
	}
	if a.minor_lil_sucker != 0 {
		b.siphoned = b.siphonedUntil > t ? min(3, b.siphoned + 1) : 1
		b.siphonedUntil = t + 3
		a.siphoning = a.siphoningUntil > t ? min(3, a.siphoning + 1) : 1
		a.siphoningUntil = t + 3
	}
	if b.minor_cold_hearted != 0 {
		a.cold = a.coldUntil > t ? min(4, a.cold + 1) : 1
		a.coldUntil = t + 2
	}
	if b.hp != 0 && b.minor_barkskin != 0 && b.barkReady <= t {
		b.barkReady = t + 1
		hit(w, b, a, 21, PHYSICAL, t)
	}
}

blessDelay :: proc "contextless" (w: ^World, b: ^Actor, n: f64, t: f64, slot: f64) -> f64 {
	if n <= 0 || slot > BASIC - 1 || b.minor_delayed_fate == 0 {
		return n
	}
	if !has_room(w, b.fates, len(b.fateUntil)) { return 0 }
	b.fateUntil[int(b.fates)] = t + 3
	b.fateRate[int(b.fates)] = n * f64(0.2) / 3
	b.fates += 1
	return f64(0.8) * n
}

blessDot :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if a.minor_festering_wounds != 0 {
		b.blight = t + 3
	}
	if a.minor_taste_of_iron != 0 {
		a.ironUntil = t + 3
	}
}

blessRegen :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor) -> f64 {
	n: f64
	n = 0
	if (a.minor_leech != 0 || b.minor_leech != 0) && nearby(w, a, b, 550) {
		if a.minor_leech != 0 {
			n += 2 * b.baseRegen
		}
		if b.minor_leech != 0 {
			n -= 2 * a.baseRegen
		}
	}
	return max(-a.regen, n)
}

contact :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if a.combatEnd <= t {
		a.combatStart = t
		a.plating[MAGICAL] = 0
		a.plating[PHYSICAL] = a.plating[MAGICAL]
	}
	a.combatEnd = t + 5
}

blessDamage :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, kind: f64, lost: f64) {
	armor: f64
	contact(w, a, t)
	contact(w, b, t)
	b.lastHurt = t
	if a.minor_bioluminescence != 0 {
		b.bioUntil = t + 4
	}
	if a.minor_blood_bank != 0 {
		if !has_room(w, a.bloods, len(a.bloodBankUntil)) { return }
		a.bloodBankUntil[int(a.bloods)] = t + 3
		a.bloodBankDamage[int(a.bloods)] = lost
		a.bloods += 1
	}
	if a.eternal == id_nihil {
		if a.doomUntil == 0 || a.doomUntil < t {
			a.doomNext = t + 3
		}
		a.doomUntil = t + 3
	}
	if b.hp == 0 {
		return
	}
	if b.minor_mending != 0 {
		b.mendingUntil = t + 3
		b.mendingHp = (f64(0.025) + f64(0.01) * 3) * (b.maxHp - b.hp) / 3
	}
	if b.minor_adaptive_plating != 0 && kind != TRUE_DAMAGE {
		b.plating[int(kind)] = min(10, b.plating[int(kind)] + 1)
	}
	if b.eternal == id_idrisil && fraction(w, b) < f64(0.3) && b.hp + lost >= b.maxHp * f64(0.3) &&
		b.idrisilReady <= t {
		armor = b.physical + b.magical + blessArmor(w, b, a, PHYSICAL, t, 1) + blessArmor(w, b, a, MAGICAL, t, 1)
		protect(w, b, f64(1.5) * armor, t + 4, t)
		b.idrisilReady = t + 75 - f64(2.5) * 17
	}
}

fearBonus :: proc "contextless" (w: ^World, a: ^Actor) -> f64 {
	return f64(0.04) * a.fearGain / (f64(1.04) + f64(0.04) * a.cond_fearless)
}

blessTakedown :: proc "contextless" (w: ^World, a: ^Actor, kill: f64, t: f64) {
	cost, prior, result: f64
	a.earnedTakedowns += 1
	if a.eternal == id_satariel {
		prior = a.cond_fearless + a.fearGain
		if prior < 6 {
			cost = a.melee != 0 ? f64(0.065) : f64(0.075)
			a.maxHp *= 1 - cost / (f64(0.94) - cost * prior)
			a.hp = min(a.maxHp, a.hp)
			a.fearGain += 1
		}
	}
	if a.eternal == id_lotus {
		result = floor(rand(w) * 4)
		if result == 0 {
			a.lotusDamage += f64(0.01)
		}
		if result == 1 {
			a.lotusHaste += 4
		}
		if result == 2 {
			a.lotusSpeed += f64(0.0075)
		}
		if result == 3 {
			if a.lotusGrant == 0 {
				a.lotusGrant = f64(0.0125) * a.maxHp / (1 + f64(0.0125) * a.cond_lotusHealth)
			}
			a.maxHp += a.lotusGrant
		}
	}
	if a.minor_masterpiece != 0 {
		a.masterpiece = min(5, (a.masterpieceUntil > t ? a.masterpiece : 0) + 1)
		a.masterpieceUntil = t + 12
	}
	if a.minor_tithe_of_death != 0 {
		mana(w, a, f64(0.15) * a.maxMana)
	}
	if a.minor_cannibalism != 0 {
		a.maxHp += 25 * (a.minor_bulk != 0 ? f64(1.03) + f64(0.002) * 18 : 1)
	}
	if a.minor_dominance != 0 {
		heal(w, a, 100 + f64(0.15) * (a.maxHp - a.hp), t)
	}
	if kill == 0 {
		return
	}
	if a.minor_roses != 0 {
		a.rosesUntil = t + 8
	}
	if a.minor_sacrifice != 0 {
		a.sacrificeUntil = t + 5
		a.sacrificeMp = f64(0.25) * max(0, a.maxMana - a.mana) / 5
	}
	if a.minor_voracity != 0 {
		heal(w, a, a.maxHp * f64(0.0075), t)
	}
	if a.minor_cull_the_weak != 0 {
		mana(w, a, f64(0.0125) * max(0, a.maxMana - a.mana))
	}
}

doom :: proc "contextless" (w: ^World, a: ^Actor) -> f64 {
	return a.eternal == id_nihil ? a.doomEarned * (1 + f64(0.175) * (17 + a.takedowns + a.earnedTakedowns)) : 0
}

blessCooldowns :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, dt: f64) {
	hasteValue, i, progress, rating, regen: f64
	progress = 0
	if a.minor_arcane_resonance != 0 {
		regen = a.manaRegen + a.aions
		progress += min(f64(0.5), regen * f64(0.006))
	}
	hasteValue = a.lotusHaste
	if a.minor_perfection != 0 {
		hasteValue += 25 * ((fraction(w, a) > f64(0.85) ? 1.0 : 0.0) - 1)
	}
	if a.minor_tithe_of_death != 0 {
		hasteValue += 2 * max(0, min(15 - a.takedowns, a.earnedTakedowns))
	}
	hasteValue += 2 * frequency(w, a, b, t)
	if a.phylacteryUntil >= t {
		progress += f64(0.75)
		refundSlot(w, a, t, ULTIMATE, 0, f64(0.75) * dt)
	}
	if progress != 0 || hasteValue != 0 {
		for i = 0; i < 3; i += 1 {
			rating = a.hasteAtCast[int(i)] != 0 ? a.hasteAtCast[int(i)] : a.abilityHaste
			refundSlot(w, a, t, i, 0, dt * (progress + hasteValue / (100 + rating)))
		}
	}
}

restoreTime :: proc "contextless" (w: ^World, until: f64, t: f64) -> f64 {
	return min(STEP, max(0, until - (t - STEP)))
}

blessTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	dealt, delta, i, n: f64
	if a.hp == 0 {
		return
	}
	if a.fates != 0 {
		n = 0
		for i = 0; i < a.fates; i += 1 {
			delta = min(STEP, max(0, a.fateUntil[int(i)] - t + STEP))
			dealt = healthLoss(w, a, delta * a.fateRate[int(i)])
			b.damage += dealt
			if dealt != 0 {
				contribution(w, b, a, t)
			}
			if a.hp == 0 {
				return
			}
			if a.fateUntil[int(i)] > t {
				a.fateUntil[int(n)] = a.fateUntil[int(i)]
				a.fateRate[int(n)] = a.fateRate[int(i)]
				n += 1
			}
		}
		a.fates = n
	}
	if a.bloods != 0 {
		n = 0
		for i = 0; i < a.bloods; i += 1 {
			if a.bloodBankUntil[int(i)] > t {
				a.bloodBankUntil[int(n)] = a.bloodBankUntil[int(i)]
				a.bloodBankDamage[int(n)] = a.bloodBankDamage[int(i)]
				n += 1
			}
		}
		a.bloods = n
	}
	if a.minor_patina != 0 && a.patina == 0 && t - max(a.lastHurt, a.lastPatina) >= 10 {
		protect(w, a, 200, infinity(), t)
		a.lastPatina = t
		a.patina = 1
		a.shieldType[int(a.shields - 1)] = id_patina
	}
	if t <= 0 {
		return
	}
	if a.doomNext != 0 && a.doomNext <= t && a.doomNext <= a.doomUntil {
		a.doomEarned += 1
		a.doomNext += 3
	}
	if a.minor_from_the_abyss != 0 && (a.combatEnd > t || a.hidden > t) {
		heal(w, a, STEP * f64(0.002) * 4 * a.maxHp, t)
	}
	if a.mendingUntil >= t {
		heal(w, a, restoreTime(w, a.mendingUntil, t) * a.mendingHp, t)
	}
	if a.sacrificeUntil >= t {
		mana(w, a, restoreTime(w, a.sacrificeUntil, t) * a.sacrificeMp)
	}
	if a.harmonicUntil >= t {
		delta = restoreTime(w, a.harmonicUntil, t)
		heal(w, a, delta * a.harmonicHp, t)
		mana(w, a, delta * a.harmonicMp)
	}
	blessCooldowns(w, a, b, t, min(STEP, max(0, t - a.haltedUntil)))
}

blessMove :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	x: f64
	x = 1 - f64(0.03) * (a.coldUntil > t ? a.cold : 0)
	x *= 1 + f64(0.02) * ((a.siphoningUntil > t ? a.siphoning : 0) - (a.siphonedUntil > t ? a.siphoned : 0))
	if a.roarUntil > t {
		x *= f64(1.25)
	}
	if a.inescapableUntil > t && a.immuneUntil <= t {
		x *= f64(0.75)
	}
	if a.lotusSpeed != 0 {
		x *= 1 + a.lotusSpeed / (1 + f64(0.0075) * a.cond_lotusSpeed)
	}
	if a.minor_masterpiece != 0 && a.masterpieceUntil > t {
		x *= 1 + f64(0.05) * a.masterpiece
	}
	if a.manaCharges == 400 && a.cond_manaCharges < 400 {
		x *= f64(1.04)
	}
	if a.minor_patina != 0 && a.patina != 0 {
		x *= f64(1.03)
	}
	if a.minor_omnipresent != 0 && a.combatEnd <= t {
		x *= f64(1.07)
	}
	return x
}

blessArmor :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, kind: f64, t: f64, prior: f64 = 0) -> f64 {
	base, n, ready: f64
	base = kind == PHYSICAL ? a.physical : a.magical
	n = doom(w, a)
	if a.eternal == id_idrisil {
		ready = ((prior != 0 || fraction(w, a) > f64(0.3)) && a.idrisilReady <= t ? 1.0 : 0.0)
		n += base * ((ready != 0 ? f64(1.15) : 1) / f64(1.15) - 1)
	}
	if a.rusted != 0 && b.hp != 0 && b.rustUntil > t {
		n += f64(0.7) * (kind == PHYSICAL ? b.physical : b.magical) * b.rust
	}
	if a.minor_convection != 0 && b.hp != 0 && b.pilowUntil > t {
		n += 4 * b.pilow
	}
	if a.combatEnd > t {
		n += base * f64(0.01) * a.plating[int(kind)]
	}
	return n
}

blessPower :: proc "contextless" (w: ^World, a: ^Actor, kind: f64) -> f64 {
	n: f64
	n = doom(w, a) * (kind == MAGICAL ? 2 : 1)
	if a.fearGain != 0 {
		n += (kind == MAGICAL ? a.ap : a.ad) * fearBonus(w, a)
	}
	if kind == MAGICAL && a.minor_runic_focus != 0 && a.maxMana != 0 {
		n += a.ap * (1 + f64(0.15) * a.mana / a.maxMana - 1)
	}
	return n
}

isArea :: proc "contextless" (w: ^World, a: ^Actor, slot: f64) -> bool {
	return slot < BASIC && a.area[int(slot)] != 0
}

blessFactor :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, kind: f64, slot: f64) -> f64 {
	f: f64
	if kind == TRUE_DAMAGE {
		return a.minor_fragrance != 0 && gap(w, a, b) <= 800 ? f64(1.12) : 1
	}
	f = 1
	if a.minor_bloatware != 0 {
		f *= 1 + f64(0.005) * 6
	}
	if b.minor_bloatware != 0 {
		f *= 1 - f64(0.0075) * 6
	}
	if b.minor_dampening != 0 && gap(w, a, b) > 1100 {
		f *= f64(0.9)
	}
	if a.minor_fracture != 0 && b.rustUntil > t && b.rustStacks == 4 {
		f *= f64(1.03) + f64(0.002) * 18
	}
	if a.minor_prima_donna != 0 {
		f *= f64(1.1)
	}
	if b.minor_prima_donna != 0 {
		f *= f64(1.06)
	}
	if b.minor_immaculate != 0 && fraction(w, b) > f64(0.85) {
		f *= f64(0.9)
	}
	if a.minor_fragrance != 0 && kind == MAGICAL && gap(w, a, b) <= 800 {
		f *= f64(1.04)
	}
	if a.eternal == id_lotus {
		f *= 1 + f64(0.01) * a.cond_lotusDamage + a.lotusDamage
	}
	if a.minor_masterpiece != 0 && a.masterpieceUntil > t {
		f *= 1 + f64(0.04) * a.masterpiece
	}
	if a.ironUntil > t {
		f *= f64(1.06)
	}
	if a.minor_jealousy != 0 {
		f *= f64(1.01) + f64(0.07) * min(1, (1 - fraction(w, a)) / f64(0.8))
	}
	if a.minor_growing_threat != 0 && (a.cond_minutes == 0 || a.cond_minutes >= 16) {
		f *= f64(1.12)
	}
	if b.bioUntil > t {
		f *= f64(1.03)
	}
	if a.pilowUntil > t {
		f *= 1 - f64(0.04) * a.pilow
	}
	if b.pilowUntil > t && a.minor_neurotoxin != 0 {
		f *= 1 + f64(0.015) * b.pilow
	}
	if a.minor_psychosis != 0 {
		f *= f64(1.03) + f64(0.003) * 18
	}
	if a.minor_alphas_court != 0 {
		f *= f64(1.06)
	}
	if b.minor_golden_mane != 0 && slot != EFFECT && !(isArea(w, a, slot)) {
		f *= f64(0.92)
	}
	if b.minor_sub_surface != 0 && isArea(w, a, slot) {
		f *= f64(0.93)
	}
	if a.minor_millennia != 0 && slot == ULTIMATE {
		f *= 1 + f64(0.0075) * (a.cond_minutes != 0 ? a.cond_minutes : 30)
	}
	return f
}

blessSpeed :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) -> f64 {
	f, flat: f64
	f = 1 - f64(0.03) * (a.icyUntil > t ? a.icy : 0)
	if a.exarchUntil > t {
		f *= f64(1.1)
	}
	if a.fearGain != 0 {
		f *= 1 + fearBonus(w, a)
	}
	if a.rusted != 0 {
		f *= 1 + f64(0.02) * frequency(w, a, b, t)
	}
	if a.minor_ferocity != 0 && a.combatEnd > t {
		f *= 1 + f64(0.01) * floor(t - a.combatStart)
	}
	flat = 0
	if a.minor_feeding_frenzy != 0 && nearby(w, a, b, 1200) {
		flat += 10
	}
	if a.windUntil > t {
		flat += 33
	}
	return f * (1 + flat / a.attackSpeed)
}

blessLife :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	i, total: f64
	total = 0
	for i = 0; i < a.bloods; i += 1 {
		if a.bloodBankUntil[int(i)] > t {
			total += a.bloodBankDamage[int(i)]
		}
	}
	return a.life + f64(0.75) * floor(total / 100)
}

marrowRatio :: proc "contextless" (w: ^World, a: ^Actor, slot: f64, t: f64) -> f64 {
	hi, lo: f64
	if a.eternal == id_satariel && a.minor_risen != 0 && a.cond_fearless < 3 &&
		a.cond_fearless + a.fearGain >= 3 {
		return f64(0.15)
	}
	if a.minor_growing_threat != 0 && a.cond_minutes == 0 {
		return f64(0.05)
	}
	if a.eternal != id_marrow {
		return 0
	}
	lo = f64(0.06) + f64(0.01) * 3
	hi = f64(0.15) + f64(0.05) * 3
	return (lo + (hi - lo) * (1 - fraction(w, a))) * (isArea(w, a, slot) ? f64(0.65) : 1) * (a.rosesUntil > t ? f64(1.5) : 1)
}
