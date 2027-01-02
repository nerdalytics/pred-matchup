package duels

near :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, r: f64 = 550) -> bool {
	return b.hp > 0 && gap(w, a, b) <= r && b.stasis == 0
}

fortitude :: proc "contextless" (w: ^World, a: ^Actor, until: f64, rate: f64) {
	if !has_room(w, a.hots, len(a.hotUntil)) { return }
	a.hotUntil[int(a.hots)] = until
	a.hotRate[int(a.hots)] = rate
	a.hots += 1
}

leaveShadow :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	a.camoAnchor = 0
	a.camoBoost = t + 3
	a.shadowReady = t + 10
	if a.has_envy != 0 {
		a.envyUntil = t + f64(2.5)
	}
}

itemCast :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, s: f64, t: f64) {
	mobile, n, slot, teleport: f64
	if a.camoAnchor != 0 {
		leaveShadow(w, a, t)
	}
	slot = f64(i64(s) % i64(4))
	if a.bladeReady <= t && (a.has_augmentation != 0 || a.has_elafrost != 0 || a.has_crescelia != 0 ||
		a.has_solaris != 0 || a.has_oathkeeper != 0) {
		a.bladeUntil = t + 4
	}
	if a.has_syonic_echo != 0 {
		a.duplicates = 3
		a.duplicateUntil = t + 3
		if a.melee != 0 {
			a.next = t
		}
	}
	if a.has_golems_gift != 0 {
		a.stoneSkin = min(5, a.stoneSkin + 1)
	}
	if a.has_painweaver != 0 {
		a.splice = a.spliceUntil > t ? min(4, a.splice + 1) : 1
		a.spliceUntil = t + 4
	}
	if a.has_volcanica != 0 {
		refund(w, a, t, 0, (slot == ULTIMATE ? f64(1.5) : f64(0.5)) * ((a.hero == id_eden || a.hero == id_wukong) ? f64(0.4) : 1), slot)
	}
	if slot == ALTERNATE && a.has_alternata != 0 {
		refund(w, a, t, f64(0.12), 0, slot)
	}
	if a.has_orb_of_growth != 0 || a.has_orb_of_enlightenment != 0 {
		fortitude(w, a, t + 5, (a.maxHp - a.hp) * f64(0.03) / 5)
	}
	if a.has_inquisition != 0 && a.psywaveReady <= t {
		a.psywaveReady = t + f64(1.5)
		if near(w, a, b) {
			hit(w, a, b, (45 + f64(0.015) * bonusHealth(w, a)) * a.itemFactor, MAGICAL, t)
		}
	}
	mobile = (a.type[int(s)] == id_MOBILITY && (a.hero != id_murdock && a.hero != id_morigesh && a.hero != id_skylar && a.hero != id_gideon) ? 1.0 : 0.0)
	if mobile != 0 || slot == ULTIMATE && (a.hero == id_adele || a.hero == id_bayle || a.hero == id_boris ||
		a.hero == id_countess || a.hero == id_kallari || a.hero == id_steel || a.hero == id_yurei ||
		a.hero == id_zarus) {
		if a.has_berserkers_axe != 0 && a.blitzReady <= t {
			a.blitzUntil = t + 3
		}
		if a.has_envy != 0 {
			a.envyUntil = t + f64(2.5)
		}
	}
	teleport = (a.hero == id_gideon && slot == SECONDARY || a.hero == id_serath && slot == PRIMARY ? 1.0 : 0.0)
	if slot != ULTIMATE && (mobile != 0 || teleport != 0) && a.has_helix_treads != 0 && a.echoReady <= t {
		// Helix refunds this cast before it enters the charge queue.
		a.cd[int(slot)] = reduced(w, t, a.cd[int(slot)], f64(0.5), 0)
		a.echoReady = t + 15
		a.echoPenUntil = t + 5
	}
	if slot != ULTIMATE {
		return
	}
	if a.has_spear_of_desolation != 0 {
		a.spearUntil = t + 6
	}
	if a.has_elysia != 0 && a.bloomReady <= t {
		a.bloomReady = t + 30
		a.bloomUntil = t + 6
	}
	if a.has_tyranny != 0 && a.oppressReady <= t {
		a.tyrantUntil = t + 8
		a.oppressReady = t + 45
	}
	if a.has_giants_ring != 0 && a.giantReady <= t {
		a.giantReady = t + 30
		a.giantUntil = t + 6
	}
	if a.has_heretics_blade != 0 && a.coldSteelReady <= t {
		a.coldSteelUntil = t + 7
		a.coldSteelReady = t + 30
	}
	if a.has_truesilver_bracelet != 0 && a.reprisalReady <= t {
		n = 100 + f64(0.18) * bonusHealth(w, a)
		a.reprisalReady = t + 40
		a.reprisalInitial = n
		a.reprisal = a.reprisalInitial
		a.reprisalUntil = t + 4
		shield(w, a, n, t + 4, id_reprisal)
	}
}

itemBasicReceived :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if a.has_giants_ring != 0 && a.retributionReady <= t {
		a.retributionReady = t + f64(0.5)
		refund(w, a, t, 0, a.giantUntil > t ? f64(0.5) : f64(0.25))
	}
}

itemControl :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if a.has_dawnstar != 0 {
		a.crusader = 1
		a.crusaderUntil = t + 3
		b.debilitated = b.debilitatedUntil > t ? min(5, b.debilitated + 1) : 1
		b.debilitatedUntil = t + 3
	}
	if a.has_vortex_stone != 0 && a.vortexReady <= t {
		a.vortexReady = t + 12
		refund(w, a, t, f64(0.2))
		shield(w, a, a.maxHp * (a.melee != 0 ? f64(0.1) : f64(0.05)), t + 4)
	}
}

itemTakedown :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	gain: f64
	if a.hp == 0 {
		return
	}
	if a.has_amulet_of_chaos != 0 {
		refund(w, a, t, f64(0.65))
		if a.maxMana != 0 {
			a.mana += f64(0.35) * (a.maxMana - a.mana)
		}
	}
	if a.has_penumbra != 0 {
		refund(w, a, t, 0, 4)
	}
	if a.has_astral_catalyst != 0 && a.cd[ULTIMATE] > t {
		refundSlot(w, a, t, ULTIMATE, f64(0.25))
	}
	if a.tyrantUntil > t {
		a.tyrantUntil = t + 8
	}
	if a.has_nightfall != 0 {
		shield(w, a, 400, t + f64(3.5))
	}
	if a.has_draconum != 0 && a.gearHeal != 0 {
		heal(w, a, f64(1.2) * bonusPower(w, a) + f64(0.06) * (a.maxHp - a.hp), t)
	}
	if a.has_tainted_scepter != 0 {
		a.malice = 15
	}
	if a.has_solstice != 0 {
		a.pendulum = 100
	}
	if a.has_malady != 0 {
		a.demiseReady = t
	}
	if a.has_luxforge_lantern != 0 {
		a.lumos = min(30 - a.initialLumos, a.lumos + 2)
	}
	if a.has_overlord != 0 {
		gain = 5 + (a.devourer < 100 && a.devourer + 5 >= 100 ? 125 : 0)
		a.devourer += 5
		a.maxHp += gain
		a.hp += gain
	}
}

rebirth :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if a.hp != 0 || a.reviveAt > t {
		return
	}
	a.reviveAt = 0
	a.hp = min(a.maxHp, a.baseHealth * f64(0.5))
	a.mana = a.maxMana
	a.hexUntil = 0
	a.reprisalInitial = a.hexUntil
	a.reprisal = a.reprisalInitial
	a.spiritBleedUntil = a.reprisal
	a.hexfireNext = a.spiritBleedUntil
	a.burns = a.hexfireNext
	a.shields = 0
	clearBuff(w, a)
	a.buffUntil = 0
	a.hidden = t
	cleanse(w, a, t)
}

trade :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	a.itemCombat = 1
	if a.has_vainglory != 0 && a.vanityReady <= t {
		a.vanity = a.vanityUntil > t ? min(10, a.vanity + 1) : 1
		a.vanityUntil = t + 4
		a.vanityReady = t + f64(0.5)
	}
	if a.has_fist_of_razuul != 0 || a.has_forticus != 0 {
		a.tradeUntil = t + 3
		if a.tradeNext == 0 {
			a.tradeNext = t + 1
		}
	}
}

itemDefeat :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if a.has_rebirth != 0 && a.rebirthReady <= t {
		a.rebirthReady = t + 300
		a.reviveAt = t + 3
		cancelCasts(w, a, b, t)
	}
}

threshold :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if a.hp == 0 {
		return
	}
	if a.has_forticus != 0 && a.forticusReady <= t {
		a.forticusReady = t + 10
		shield(w, a, f64(0.06) * a.maxHp, t + 3)
	}
	if a.hp >= a.maxHp * f64(0.4) {
		return
	}
	if a.has_legacy != 0 && a.legacyReady <= t {
		cleanse(w, a, t)
		a.immuneUntil = max(a.immuneUntil, t + 3)
		a.legacyReady = t + 60
	}
	if a.has_azure_core != 0 && a.spiritReady <= t {
		shield(w, a, 100 + f64(0.1) * a.maxMana, t + 5)
		a.spiritReady = t + 90
	}
	if a.has_equinox != 0 && a.equinoxReady <= t {
		shield(w, a, 750, t + 4)
		a.equinoxReady = t + 90
	}
	if a.has_salvation != 0 && a.hp < a.maxHp * f64(0.3) && a.salvationReady <= t {
		shield(w, a, a.maxHp * (a.melee != 0 ? f64(0.25) : f64(0.125)), t + 6)
		a.salvationUntil = t + 6
		a.salvationReady = t + 60
	}
}

blight :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, kind: f64, skill: f64) {
	if a.has_tainted_totem != 0 || kind == PHYSICAL && (a.has_tainted_blade != 0 ||
		a.has_tainted_trident != 0) {
		b.blight = max(b.blight, t + 3)
	}
	if kind == MAGICAL {
		if a.has_tainted_scepter != 0 {
			b.blight = t + 4
		}
		if b.has_tainted_bastion != 0 {
			a.blight = max(a.blight, t + 3)
		}
	}
	if skill != 0 && a.has_tainted_blade != 0 && b.blight > t {
		b.hexUntil = t + 3
	}
}

stifle :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	a.stifled = a.stifledUntil > t ? min(5, a.stifled + 1) : 1
	a.stifledUntil = t + f64(2.5)
}

itemDamage :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, kind: f64, slot: f64, lost: f64) {
	i, overflow, skill: f64
	skill = (slot < BASIC ? 1.0 : 0.0)
	a.gearHeal = 1
	if skill != 0 && a.has_soulbinder != 0 && gap(w, a, b) >= 1450 && a.farseerReady <= t {
		a.farseerPower += a.magicFactor
		a.farseerReady = t + 8
	}
	if a.has_basilisk != 0 && b.corrodeUntil > t && b.corrode >= 6 {
		a.erosionUntil = t + 2
	}
	if b.has_echelon_cloak != 0 {
		b.stillSince = t
		if b.camoAnchor != 0 {
			leaveShadow(w, b, t)
		}
	}
	trade(w, a, t)
	trade(w, b, t)
	blight(w, a, b, t, kind, skill)
	threshold(w, b, t)
	if b.has_warp_stream != 0 {
		b.warpLock = t + 2
	}
	if b.has_hexbound_bracers != 0 && b.maxMana != 0 {
		b.mana = min(b.maxMana, b.mana + f64(0.15) * lost)
	}
	if kind == PHYSICAL && b.has_golems_gift != 0 {
		b.stoneSkin = max(0, (b.skinInit != 0 ? b.stoneSkin : 5) - 1)
		b.skinInit = 1
	}
	if kind == MAGICAL {
		if b.has_crystalline_cuirass != 0 && b.crystalReady <= t {
			b.celestite = b.celestiteUntil > t ? min(5, b.celestite + 1) : 1
			b.celestiteUntil = t + 5
			b.crystalReady = t + f64(0.5)
		}
		if a.has_world_breaker != 0 && a.fiendReady <= t {
			a.fiend = a.fiendUntil > t ? min(6, a.fiend + 1) : 1
			a.fiendUntil = t + f64(4.5)
			a.fiendReady = t + 1
		}
	}
	if slot == BASIC {
		if b.has_frostguard != 0 {
			stifle(w, a, t)
		}
		if a.has_terminus != 0 && a.life != 0 {
			overflow = max(0, lost * a.life / 100 - (a.maxHp - a.hp))
			if overflow != 0 {
				for i = 0; i < a.shields; i += 1 {
					if a.shieldType[int(i)] == id_anon {
						break
					}
				}
				if i == a.shields {
					a.shieldHp[int(i)] = 0
					a.shieldUntil[int(i)] = infinity()
					a.shieldType[int(i)] = id_anon
					a.shields += 1
				}
				a.shieldHp[int(i)] = min(f64(0.85) * physical(w, a), a.shieldHp[int(i)] + overflow)
			}
		}
	}
	if a.has_earthshaker != 0 {
		a.battleborn = min(10, (a.battlebornUntil > t ? a.battleborn : 0) + (a.melee != 0 ? 2 : 1))
		a.battlebornUntil = t + 3
	}
	if a.has_draconum != 0 {
		a.surgeHealing = a.surgeHealingUntil > t ? min(10, a.surgeHealing + 1) : 1
		a.surgeHealingUntil = t + 5
	}
	if a.has_combustion != 0 && a.pyroReady > t {
		a.pyroReady -= f64(0.5)
	}
	if a.salvationUntil > t {
		heal(w, a, lost * f64(0.1), t)
	}
	if skill != 0 && a.has_nightfall != 0 {
		heal(w, a, f64(0.06) * lost, t)
	}
	if slot == ULTIMATE && a.has_overseer != 0 {
		heal(w, a, f64(0.25) * lost, t)
	}
	if kind == MAGICAL && a.has_lifebinder != 0 {
		heal(w, a, f64(0.01) * floor(10 * (1 - fraction(w, a))) * lost, t)
	}
	if b.hp != 0 && a.has_malady != 0 && b.hp < b.maxHp * f64(0.4) && a.demiseReady <= t {
		a.demiseReady = t + 45
		a.demise = (a.demise != 0 ? a.demise : a.cond_demise) + 1
		hit(w, a, b, (20 + f64(0.15) * bonusPower(w, a) + 4 * (a.demise - 1)) * a.itemFactor, PHYSICAL, t)
	}
}

trading :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	bonus: f64
	if a.tradeUntil == 0 {
		return
	}
	if a.tradeUntil < t {
		a.maxHp -= a.swellHealth
		a.hp = min(a.maxHp, a.hp)
		a.tradeNext = 0
		a.tradeUntil = a.tradeNext
		a.swell = a.tradeUntil
		a.swellHealth = a.swell
	} else if t >= a.tradeNext {
		a.tradeNext += 1
		if a.has_fist_of_razuul != 0 {
			a.razuul = min(4, a.razuul + 1)
		}
		if a.has_forticus != 0 {
			bonus = f64(0.005) * a.baseHealth
			a.swell += 1
			a.swellHealth += bonus
			a.maxHp += bonus
			a.hp += bonus
		}
	}
}

itemPowers :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	ad, ap: f64
	if a.has_golems_gift != 0 && (a.skinInit == 0 || a.combatEnd <= t) {
		a.stoneSkin = 5
		a.skinInit = 1
	}
	ap = a.farseerPower + 4 * a.stoneSkin
	ad = a.lumos
	if a.has_lifebinder != 0 {
		ap += f64(2.5) * floor(10 * (1 - fraction(w, a)))
	}
	if a.has_dynamo != 0 {
		if a.ap > a.ad - a.basePower {
			ap += 30
		} else {
			ad += 20
		}
	}
	if a.has_spirit_of_amir != 0 {
		ap += f64(0.08) * (a.ap + ap)
	}
	if a.has_spellbreaker != 0 && a.veilReady <= t {
		ap += f64(0.15) * (a.ap + ap)
	}
	if b.has_wardens_faith != 0 && nearby(w, a, b, 550) {
		ad -= f64(0.08) * (a.ad + ad)
	}
	a.itemPower = ad
	a.itemMagic = ap
}

auras :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	dealt: f64
	a.matrixAura = (b.has_flux_matrix != 0 && nearby(w, a, b, 550) ? 1.0 : 0.0)
	a.charmed = (b.has_tainted_charm != 0 && nearby(w, a, b, 750) ? 1.0 : 0.0)
	if a.charmed != 0 {
		a.blight = max(a.blight, t + f64(0.25))
	}
	if a.has_frosted_lure != 0 && a.lureReady <= t {
		if w.recovering != 0 || !(near(w, a, b, 650)) {
			a.lureAt = 0
		} else if a.lureAt == 0 {
			a.lureAt = t + 4
		}
		if a.lureAt != 0 && a.lureAt <= t {
			a.lureReady = t + 45
			a.lureAt = 0
			dealt = hit(w, a, b, (80 + f64(0.04) * a.maxHp) * a.itemFactor, TRUE_DAMAGE, t)
			itemSlow(w, b, t, f64(0.4), f64(1.5))
			shield(w, a, f64(1.5) * dealt, t + 4)
		}
	}
	if a.has_frostguard != 0 && a.stifleNext <= t {
		a.stifleNext = t + 1
		if w.recovering == 0 && near(w, a, b, 850) {
			stifle(w, b, t)
		}
	}
}

shadow :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if a.x != a.lastShadowX || a.y != a.lastShadowY {
		a.lastShadowX = a.x
		a.lastShadowY = a.y
		a.stillSince = t
	}
	if a.camoAnchor != 0 {
		if dist(w, a.x, a.y, a.camoX, a.camoY) >= 800 {
			leaveShadow(w, a, t)
		}
	} else if t - a.stillSince >= 2 && a.shadowReady <= t {
		a.camoAnchor = 1
		a.camoX = a.x
		a.camoY = a.y
		a.camoBoost = infinity()
	}
	if a.camoBoost > t {
		heal(w, a, f64(0.01) * (a.maxHp - a.hp) * STEP, t)
		if a.maxMana != 0 {
			a.mana += f64(0.01) * (a.maxMana - a.mana) * STEP
		}
	}
}

itemClocks :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	i, missing, n, rating, regen: f64
	if a.has_echelon_cloak != 0 {
		shadow(w, a, t)
	}
	if a.has_timewarp != 0 {
		if a.chime == 0 {
			a.chime = 8
		}
		if t >= a.chime {
			refund(w, a, t, 0, 1)
			a.chime += 8
		}
	}
	if t <= 0 {
		return
	}
	if a.hots != 0 {
		n = 0
		for i = 0; i < a.hots; i += 1 {
			if t <= a.hotUntil[int(i)] {
				heal(w, a, a.hotRate[int(i)] * STEP, t)
			}
			if a.hotUntil[int(i)] > t {
				a.hotUntil[int(n)] = a.hotUntil[int(i)]
				a.hotRate[int(n)] = a.hotRate[int(i)]
				n += 1
			}
		}
		a.hots = n
	}
	if a.has_mistmeadow_buckler != 0 {
		a.bark = min(100, a.bark + 5 * STEP)
	}
	if a.has_raiment_of_renewal != 0 {
		regen = a.baseRegen * f64(0.05) * 18
		heal(w, a, (regen + (a.itemCombat != 0 ? 0 : f64(0.03) * (a.maxHp - a.hp))) * STEP, t)
	}
	if a.has_cursed_scroll != 0 {
		heal(w, a, a.baseRegen * f64(0.2) * floor((a.maxHp - a.hp) / 100) * STEP, t)
	}
	if a.maxMana != 0 {
		missing = a.maxMana - a.mana
		regen = a.has_hexbound_bracers != 0 ? 1 + 2 * missing / a.maxMana : 0
		a.mana = min(a.maxMana, a.mana + regen * STEP)
	}
	if a.haltedUntil <= t {
		if a.bloomUntil >= t {
			refund(w, a, t, 0, STEP * f64(0.5))
		}
		if a.tyrantUntil >= t {
			for i = 0; i < 3; i += 1 {
				rating = 100 + (a.hasteAtCast[int(i)] != 0 ? a.hasteAtCast[int(i)] : a.abilityHaste)
				refundSlot(w, a, t, i, 0, STEP * 20 / rating)
			}
		}
	}
	if a.has_tainted_scepter != 0 && a.malice < 15 {
		a.malice = min(15, floor(t - a.maliceSince))
	}
	if a.has_solstice != 0 && a.pendulum < 100 {
		a.pendulum = min(100, floor((t - a.pendulumSince) * 25 + f64(1e-09)))
	}
}

itemTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	d, i, n: f64
	if a.tremor > 0 && t > 0 && (a.ccUntil > t || a.rootUntil > t || a.slowUntil > t) {
		a.tremor = max(0, a.tremor - 50 * STEP)
	}
	if a.hexfireNext != 0 {
		for a.hexfireNext <= t && a.hexfireNext <= a.hexfireUntil {
			a.hexfireNext += f64(0.75)
			hit(w, b, a, 5 * b.itemFactor, MAGICAL, t)
		}
		if t >= a.hexfireUntil {
			a.hexfireNext = 0
		}
	}
	itemPowers(w, a, b, t)
	trading(w, a, t)
	itemClocks(w, a, t)
	auras(w, a, b, t)
	if a.reprisalInitial != 0 && (a.reprisal == 0 || a.reprisalUntil <= t || a.shields == 0) {
		n = a.reprisalInitial * f64(0.4)
		a.reprisalInitial = 0
		a.reprisal = a.reprisalInitial
		if w.recovering == 0 && near(w, a, b) {
			hit(w, a, b, n * a.itemFactor, MAGICAL, t)
		}
	}
	if a.spiritBleedUntil != 0 {
		if a.spiritBleedUntil >= t {
			d = min(a.mana, a.spiritRate * STEP)
			a.mana -= d
			if d > 0 {
				hit(w, b, a, d * f64(0.8) * b.itemFactor, TRUE_DAMAGE, t)
			}
		}
		if a.spiritBleedUntil <= t {
			a.spiritBleedUntil = 0
		}
	}
	if a.has_transference != 0 {
		for i = 0; i < a.shields; i += 1 {
			if a.shieldUntil[int(i)] <= t && a.shieldHp[int(i)] > 0 {
				fortitude(w, a, t + 3, f64(0.5) * a.shieldHp[int(i)] / 3)
			}
		}
	}
}
