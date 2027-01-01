package duels

riders :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor) -> f64 {
	health, manaValue: f64
	manaValue = a.has_resolution != 0 ? f64(0.025) * a.maxMana : 0
	health = a.has_sky_splitter != 0 ? max(12, b.hp * (a.melee != 0 ? f64(0.05) : f64(0.035))) : 0
	return a.buffHit + (manaValue + health) * a.itemFactor
}

repeatable :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, scale: f64) {
	disabled: f64
	if a.has_prophecy != 0 {
		hit(w, a, b, (20 + f64(0.15) * magic(w, a)) * scale, MAGICAL, t)
	}
	if a.has_marshal != 0 {
		hit(w, a, b, 28 * scale, MAGICAL, t)
	}
	if a.has_heretics_blade != 0 {
		disabled = (b.slowUntil > t || immobilized(w, b, t) ? 1.0 : 0.0)
		hit(w, a, b, 38 * (disabled != 0 ? f64(1.5) : 1) * scale, PHYSICAL, t)
		if a.coldSteelUntil > t {
			itemSlow(w, b, t, a.melee != 0 ? f64(0.25) : f64(0.125), f64(1.25))
		}
	}
	if a.has_tainted_rounds != 0 {
		hit(w, a, b, (f64(0.1) * bonusPower(w, a) + f64(0.2) * critPoints(w, a, t)) * (2 - fraction(w, b)) * scale, MAGICAL, t)
	}
	if a.has_rapture != 0 && gap(w, a, b) <= 475 {
		hit(w, a, b, (20 + f64(0.025) * bonusHealth(w, a) + f64(0.15) * bonusPower(w, a)) * scale, PHYSICAL, t)
	}
}

secondaryHits :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, scale: f64) {
	if b.hp == 0 {
		return
	}
	repeatable(w, a, b, t, scale)
	if a.has_mutilator != 0 {
		hit(w, a, b, f64(0.01) * b.maxHp * scale, PHYSICAL, t)
	}
	if a.has_sky_splitter != 0 {
		hit(w, a, b, max(12, b.hp * (a.melee != 0 ? f64(0.05) : f64(0.035))) * scale, PHYSICAL, t)
	}
	if a.has_resolution != 0 {
		hit(w, a, b, f64(0.025) * a.maxMana * scale, PHYSICAL, t)
	}
}

hitRefunds :: proc "contextless" (w: ^World, a: ^Actor, t: f64, on: f64, crit: f64, mode: f64) -> bool {
	charged: f64
	if a.has_ashbringer != 0 && mode < 2 {
		refund(w, a, t, (f64(0.08) + f64(0.04) * crit) * on)
	}
	if a.momentum < 0 {
		return false
	}
	charged = (a.momentum == 100 && mode != 3 ? 1.0 : 0.0)
	a.momentum = charge(w, charged != 0 ? 0 : a.momentum, 12 * on)
	if charged != 0 && a.has_omen != 0 {
		refund(w, a, t, f64(0.2))
	}
	return charged != 0
}

basicEffects :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, on: f64, crit: f64, mode: f64, scale: f64) {
	ad, ap, blade, charged, count, drainValue, n, pain, pendulum, tremor: f64
	charged = (hitRefunds(w, a, t, on, crit, mode) ? 1.0 : 0.0)
	tremor = a.tremor
	if tremor > 0 {
		a.tremor = 0
	}
	blade = (a.bladeUntil > t ? 1.0 : 0.0)
	if blade != 0 {
		a.bladeReady = t + f64(1.5)
		a.bladeUntil = 0
	}
	if b.hp == 0 {
		return
	}
	ad = physical(w, a)
	ap = magic(w, a)
	pendulum = a.pendulum
	if a.has_solstice != 0 {
		a.pendulum = 0
		a.pendulumSince = t
	}
	if a.duplicates > 0 {
		a.duplicates -= 1
	}
	if tremor > 0 {
		hit(w, a, b, (40 + f64(0.6) * a.basePower + f64(0.04) * bonusHealth(w, a)) * tremor / 100 * scale, PHYSICAL, t)
	}
	if charged != 0 {
		if a.has_omen != 0 {
			hit(w, a, b, (30 + f64(0.2) * bonusPower(w, a)) * scale, PHYSICAL, t)
		}
		if a.has_lightning_hawk != 0 {
			hit(w, a, b, (40 + f64(0.2) * bonusPower(w, a)) * scale, MAGICAL, t)
			itemSlow(w, b, t, f64(0.2), f64(0.75))
		}
		if a.has_storm_breaker != 0 {
			hit(w, a, b, (70 + f64(0.2) * ad) * scale, MAGICAL, t)
			secondaryHits(w, a, b, t, scale)
		}
	}
	if a.has_kingsbane != 0 {
		a.regicide = a.regicideUntil > t ? min(80, a.regicide + 4) : 25
		a.regicideUntil = t + f64(2.5)
		hit(w, a, b, a.regicide * scale, PHYSICAL, t)
	}
	repeatable(w, a, b, t, scale)
	if mode != 3 && a.has_dawnstar != 0 {
		b.debilitated = min(5, (b.debilitatedUntil > t ? b.debilitated : 0) + (a.melee != 0 ? 2 : 1))
		b.debilitatedUntil = t + 3
	}
	if a.has_deathstalker != 0 {
		b.virulent = b.virulentUntil > t ? min(4, b.virulent + 1) : 1
		b.virulentUntil = t + 3
	}
	if a.has_bandits_toll != 0 {
		count = (a.cd[PRIMARY] > t ? 1.0 : 0.0) + (a.cd[SECONDARY] > t ? 1.0 : 0.0) + (a.cd[ALTERNATE] > t ? 1.0 : 0.0)
		hit(w, a, b, (15 + f64(0.04) * ad * count) * scale, TRUE_DAMAGE, t)
	}
	if a.has_cursed_scroll != 0 {
		pain = 20 + f64(0.02) * a.maxHp
		hit(w, a, b, pain * scale, PHYSICAL, t)
		a.hp -= min(max(0, a.hp - a.maxHp * f64(0.35)), pain * on * 100 / (100 + max(0, wearerArmor(w, a, b, t))))
	}
	if a.has_claw_of_hermes != 0 && b.maxMana != 0 {
		drainValue = min(b.mana, b.maxMana * (b.melee != 0 ? f64(0.025) : f64(0.04)) * (a.melee != 0 ? 1 : f64(0.5)) * on)
		b.mana -= drainValue
		if on > 0 {
			hit(w, a, b, f64(0.75) * drainValue / on * scale, TRUE_DAMAGE, t)
		}
	}
	if a.has_ruination != 0 && b.maxMana != 0 && a.bleedReady <= t {
		a.bleedReady = t + 15
		b.spiritRate = (30 + f64(0.08) * b.maxMana) * on / 4
		b.spiritBleedUntil = t + 4
	}
	if a.has_solstice != 0 {
		n = (10 + ad * f64(0.0035) * pendulum) * (pendulum == 100 ? 2 : 1)
		heal(w, a, f64(1.35) * hit(w, a, b, n * scale, PHYSICAL, t), t)
	}
	if a.razuul == 4 {
		a.razuul = 0
		heal(w, a, f64(0.5) * hit(w, a, b, a.maxHp * f64(0.0375) * scale, MAGICAL, t), t)
	}
	if a.has_orion != 0 {
		a.interstellar = min(8, (a.interstellarUntil > t ? a.interstellar : 0) + on)
		a.interstellarUntil = t + f64(3.5)
	}
	if blade != 0 {
		if a.has_augmentation != 0 {
			hit(w, a, b, f64(0.9) * a.basePower * scale, PHYSICAL, t)
		}
		if a.has_crescelia != 0 {
			hit(w, a, b, (50 + f64(0.2) * ap) * scale, MAGICAL, t)
		}
		if a.has_oathkeeper != 0 {
			hit(w, a, b, (65 + f64(0.35) * ap) * scale, MAGICAL, t)
		}
		if a.has_solaris != 0 {
			n = (45 + f64(0.35) * bonusPower(w, a)) * (1 + crit * (a.critMultiplier - 1))
			heal(w, a, f64(0.5) * hit(w, a, b, n * scale, PHYSICAL, t, EFFECT, crit), t)
		}
		if a.has_elafrost != 0 && b.hp != 0 && b.stasis == 0 {
			hit(w, a, b, (50 + f64(0.02) * bonusHealth(w, a)) * scale, MAGICAL, t)
			itemSlow(w, b, t, f64(0.35), f64(1.5))
		}
	}
	if a.blitzUntil > t {
		a.blitzReady = t + 8
		a.blitzUntil = 0
		hit(w, a, b, (50 + f64(0.35) * bonusPower(w, a)) * scale, PHYSICAL, t)
		itemSlow(w, b, t, f64(0.55), 1)
	}
	if a.has_overlord != 0 {
		hit(w, a, b, a.maxHp * f64(0.01) * scale, PHYSICAL, t)
	}
	if a.has_spectra != 0 || a.has_shadebinder != 0 {
		a.prisma = (a.prismaUntil > t ? a.prisma : 0) + on
		a.prismaUntil = t + 3
		if a.prisma >= 3 {
			a.prisma = 0
			if a.has_spectra != 0 {
				hit(w, a, b, 114 * (1 + f64(0.75) * (1 - fraction(w, b))) / on * scale, MAGICAL, t)
			}
			if a.has_shadebinder != 0 && b.hp != 0 && b.stasis == 0 {
				hit(w, a, b, (25 + f64(0.25) * ap + a.itemHaste) / on * scale, MAGICAL, t)
			}
		}
	}
}

spellTriggers :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, slot: f64, scale: f64) {
	ap, malice: f64
	ap = magic(w, a)
	malice = a.malice
	if malice > 0 {
		a.malice = 0
		a.maliceSince = t
	}
	if b.spiritBleedUntil != 0 {
		b.spiritBleedUntil = t + 4
	}
	if a.has_combustion != 0 && a.pyroReady <= t {
		a.pyroReady = t + 15
		hit(w, a, b, (50 + f64(0.18) * ap) * scale, MAGICAL, t)
	}
	if a.has_noxia != 0 && a.darkReady <= t {
		if a.eyesUntil > t && a.eyesSlot != slot {
			a.darkReady = t + 8
			a.eyesUntil = 0
			hit(w, a, b, f64(0.06) * b.maxHp * scale, MAGICAL, t)
		} else {
			a.eyesUntil = t + 3
			a.eyesSlot = slot
		}
	}
	if a.has_voidbinder != 0 {
		burn(w, b, id_voidfire, (30 + f64(0.06) * ap) * (2 - fraction(w, b)) * a.itemFactor, t, 3, MAGICAL)
	}
	if a.has_stigmata != 0 {
		if b.hexfireNext == 0 {
			b.hexfireNext = t + f64(0.75)
		}
		b.hexfireUntil = t + 3
	}
	if a.has_dreambinder != 0 {
		itemSlow(w, b, t, f64(0.3), 1)
	}
	if a.has_the_perforator != 0 {
		itemSlow(w, b, t, f64(0.1), 1)
	}
	if malice > 0 {
		hit(w, a, b, (f64(1.5) + f64(0.01) * ap) * malice * scale, MAGICAL, t)
	}
}

triggerItems :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, slot: f64, on: f64 = 1, crit: f64 = 0, mode: f64 = 0) {
	bonus, i, n, raw, scale: f64
	if b.stasis != 0 || b.stoneUntil > t || b.hp == 0 && slot != BASIC {
		return
	}
	scale = a.itemFactor * on
	if slot == BASIC {
		basicEffects(w, a, b, t, on, crit, mode, scale)
	} else {
		spellTriggers(w, a, b, t, slot, scale)
	}
	if b.hp == 0 {
		return
	}
	if mode == 0 && a.has_vyzar_carapace != 0 && a.smashReady <= t {
		a.scorn += 1
		if a.scorn >= 3 {
			a.scorn = 0
			a.smashReady = t + 15
			hit(w, a, b, 170 * scale, PHYSICAL, t)
			shield(w, a, 50 + f64(0.1) * a.maxHp, t + 3)
		}
	}
	if b.hp == 0 {
		return
	}
	if a.has_mutilator != 0 {
		hit(w, a, b, b.maxHp * f64(0.01) * (slot == BASIC ? 1 : f64(3.5)) * a.itemFactor * on, PHYSICAL, t)
	}
	if b.hp != 0 && mode != 3 && a.has_infernum != 0 && b.cinderUntil <= t {
		n = 0
		for i = 0; i < b.kindling; i += 1 {
			if b.kindlingUntil[int(i)] > t {
				b.kindlingUntil[int(n)] = b.kindlingUntil[int(i)]
				n += 1
			}
		}
		b.kindlingUntil[int(n)] = t + f64(2.5)
		b.kindling = n + 1
		if b.kindling == 4 {
			b.kindling = 0
			b.cinderUntil = t + 2
			bonus = max(0, b.physical - b.basePhysical)
			raw = b.maxHp * ((4 + f64(0.015) * bonusPower(w, a)) / 100) * (1 + f64(0.008) * bonus)
			burn(w, b, id_cinder, raw * a.itemFactor, t, 2, PHYSICAL)
		}
	}
}
