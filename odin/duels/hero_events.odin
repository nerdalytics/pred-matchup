package duels

// Shared hooks from hero-events.js. These run for attack, spell or
// damage events as well as passive effects on a tick. Only one opposing
// actor can own a mark or a debuff in a solo fight.

reduceAll :: proc "contextless" (w: ^World, a: ^Actor, t: f64, seconds: f64) {
	i: f64
	for i = 0; i < 4; i += 1 {
		if a.cd[int(i)] > t {
			a.cd[int(i)] = max(t, a.cd[int(i)] - seconds)
		}
	}
}

steal :: proc "contextless" (w: ^World, a: ^Actor, t: f64, power: f64, magicValue: f64, duration: f64) {
	i: f64
	a.heroPower += power
	a.heroMagic += magicValue
	i = a.expiries
	if !has_room(w, i, len(a.expiryTime)) { return }
	a.expiryTime[int(i)] = t + duration
	a.expiryPower[int(i)] = power
	a.expiryMagic[int(i)] = magicValue
	a.expiries += 1
}

transfer :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, power: f64, magicValue: f64, duration: f64) {
	steal(w, a, t, power, magicValue, duration)
	steal(w, b, t, -power, -magicValue, duration)
}

canStart :: proc "contextless" (w: ^World, a: ^Actor, s: f64, t: f64) -> bool {
	slot: f64
	slot = f64(i64(s) % i64(4))
	if a.hero == id_argus && slot == ALTERNATE {
		return a.mana >= a.cost[int(s)] && a.channelUntil <= t && a.cd[ALTERNATE] <= t
	}
	if slot != ULTIMATE {
		return true
	}
	if a.hero == id_eden {
		return a.heat >= a.cost[int(s)]
	}
	if a.hero == id_shinbi {
		return a.track == 8 && a.trackUntil > t
	}
	if a.hero == id_crunch {
		return a.lastCombo != 0
	}
	return true
}

prepareCast :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, s: f64, t: f64) {
	if a.aug == id_nightmare_extractor && a.extractAt > t {
		a.extractAt -= f64(0.2) * (a.extractAt - t)
	}
	if a.hero == id_twinblast {
		a.burstUntil = t + 4
	}
	if a.hero == id_terra && f64(i64(s) % i64(4)) == ULTIMATE {
		a.hersir = 5
	}
	if a.hero == id_zarus && f64(i64(s) % i64(4)) == ULTIMATE {
		a.gladiator = 8
		a.arenaUntil = t + 4
		a.gladiatorUntil = t + 5
	}
	if b.droneUntil > t && b.hp != 0 && dist(w, a.x, a.y, b.droneX, b.droneY) <= b.droneRadius {
		droneFire(w, b, a, t, b.droneID, 1)
	}
}

canister :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	a.cells = min(4, (a.cellsUntil > t ? a.cells : 0) + 1)
	a.cellsUntil = t + 5
}

track :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	a.track = min(8, (a.trackUntil > t ? a.track : 0) + 1)
	a.trackedUntil = t + 6
	a.trackUntil = a.trackedUntil
}

rend :: proc "contextless" (w: ^World, b: ^Actor, t: f64, ratio: f64, duration: f64) {
	b.rend = ratio
	b.rendUntil = t + duration
}

raven :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	bonus: f64
	if a.ravenAt > t {
		return
	}
	a.ravenAt = t + 15 - f64(0.5) * 17
	bonus = a.aug == id_lenore ? f64(0.3) * physical(w, a) : 0
	hit(w, a, b, amount(w, a, b, a.passive) + bonus, PHYSICAL, t)
}

hair :: proc "contextless" (w: ^World, a: ^Actor) {
	i: f64
	a.cloneHits = f64(i64(a.cloneHits + 1) % i64(5))
	if a.cloneHits != 0 {
		return
	}
	i = a.clones
	if i >= 5 + (a.aug == id_masterful_mimicry ? 1.0 : 0.0) {
		return
	}
	a.cloneX[int(i)] = i != 0 ? a.cloneX[int(i - 1)] : a.x
	a.cloneY[int(i)] = i != 0 ? a.cloneY[int(i - 1)] : a.y
	a.clones += 1
}

fullBloodlust :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> bool {
	i, n: f64
	n = 0
	for i = 0; i < a.burns; i += 1 {
		if a.burnKey[int(i)] == id_bleed && a.burnUntil[int(i)] > t {
			n += 1
		}
	}
	return n >= 6
}

warlord :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	transfer(w, a, b, t, amount(w, a, b, a.field_Power_stolen_per_hit), 0, 4)
	if fullBloodlust(w, b, t) {
		a.hasteUntil += f64(0.5)
	}
}

augmentHit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, slot: f64, lost: f64) {
	i, id, n: f64
	if b.aug == id_wanton_warden && b.hp != 0 {
		if !has_room(w, b.recoveries, len(b.healingTimes)) { return }
		b.healingTimes[int(b.recoveries)] = t + 5
		b.healingRates[int(b.recoveries)] = lost * (f64(0.04) + f64(0.03) * 17 / 17) / 5
		b.recoveries += 1
	}
	id = a.aug
	if id == id_mana_catalyst {
		a.mana = min(a.maxMana, a.mana + lost * (slot == BASIC ? f64(0.24) : f64(0.12)))
	}
	if id == id_lust_for_blood && fullBloodlust(w, b, t) {
		heal(w, a, lost * (f64(0.05) + f64(0.005) * 17), t, 1)
	}
	if slot == EFFECT {
		return
	}
	if id == id_bringer_of_mercy && slot == ALTERNATE {
		reduceAll(w, a, t, f64(0.75))
	}
	if id == id_siphoning_purge && slot == ULTIMATE {
		heal(w, a, lost * f64(0.25), t, 1)
	}
	if id == id_neverending_chase {
		refundSkill(w, a, SECONDARY, t, f64(0.03))
	}
	if id == id_deadly_finesse && slot == ALTERNATE {
		if a.cd[ALTERNATE] > t {
			a.cd[ALTERNATE] = max(t, a.cd[ALTERNATE] - f64(1.25))
		}
		a.mana = min(a.maxMana, a.mana + 20)
	}
	if id == id_scarlet_dawn && (slot != BASIC || a.cindaraUntil > t || f64(i64(a.shots) % i64(3)) == 0) {
		refundSkill(w, a, SECONDARY, t, slot == ALTERNATE ? f64(0.05) : f64(0.08))
	}
	if id == id_wrath_unleashed && (slot == BASIC || slot == PRIMARY || slot == ALTERNATE) &&
		a.cond_augment_serath_wrath_unleashed == 0 {
		n = 0
		for i = 0; i < a.wrath; i += 1 {
			if a.wrathTime[int(i)] > t {
				a.wrathTime[int(n)] = a.wrathTime[int(i)]
				n += 1
			}
		}
		if !has_room(w, n, len(a.wrathTime)) { return }
		a.wrathTime[int(n)] = t + 3
		a.wrath = n + 1
	}
	if id == id_instant_reload && slot == ULTIMATE && fraction(w, b) < f64(0.05) {
		a.damage += b.hp
		b.hp = 0
	}
}

disintegrate :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	n: f64
	if a.aug == id_arcane_engine && a.cond_augment_argus_arcane_engine == 0 && (a.arcaneEngine == 0 ||
		a.arcaneAt <= t) {
		a.arcaneEngine = a.arcaneUntil > t ? a.arcaneEngine + 1 : 1
		a.arcaneAt = t + f64(0.15)
		a.arcaneUntil = t + f64(1.5)
	}
	n = a.disintegrationUntil > t ? a.disintegration : 0
	a.disintegration = n + 1
	a.disintegrationUntil = t + 2
	if n != 0 {
		hit(w, a, b, amount(w, a, b, a.passive) * (1 + f64(0.5) * (n - 1)), MAGICAL, t)
	}
}

heroDamage :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, slot: f64, lost: f64) {
	h, i, n, paired, spell: f64
	augmentHit(w, a, b, t, slot, lost)
	if slot == EFFECT {
		return
	}
	spell = (slot != BASIC ? 1.0 : 0.0)
	h = a.hero
	if b.fieldUntil > t && b.pulseAt <= t {
		b.pulseAt = t + f64(0.5)
		if gap(w, a, b) <= 550 {
			hit(w, b, a, amount(w, b, a, b.field_Aura) / 12, MAGICAL, t)
		}
	}
	if h == id_gideon && spell != 0 {
		a.tetherUntil = t + 3
	}
	if h == id_argus && spell != 0 {
		disintegrate(w, a, b, t)
	}
	if h == id_bayle && slot == ALTERNATE {
		rend(w, b, t, f64(0.175) + f64(0.025) * a.rank[ALTERNATE], 4)
	}
	if h == id_boris && a.scentUntil > t {
		if a.strideUntil == a.scentUntil && a.stride == a.value[int(a.field_Trail_movement_speed____)] / 100 {
			a.strideUntil = t
		}
		a.scentUntil = 0
		if a.aug == id_savage_shred {
			b.savageShredUntil = t + 5
		}
		canister(w, a, t)
		slow(w, b, t, f64(0.4), f64(1.5))
	}
	if h == id_countess && spell != 0 {
		paired = (a.hitsUntil > t ? 1.0 : 0.0)
		a.hitsUntil = paired != 0 ? 0 : t + 4
		if paired != 0 || slot == ULTIMATE {
			a.hemorrhage = t + 4
			n = 0
			for i = 0; i < a.blood; i += 1 {
				if a.bloodTimes[int(i)] > t {
					a.bloodTimes[int(n)] = a.bloodTimes[int(i)]
					n += 1
				}
			}
			if !has_room(w, n, len(a.bloodTimes)) { return }
			a.bloodTimes[int(n)] = t + 4
			a.blood = n + 1
			burn(w, b, id_haemorrhage, amount(w, a, b, a.passive), t, 4, TRUE_DAMAGE, infinity())
		}
	}
	if h == id_crunch && a.rank[ULTIMATE] != 0 {
		a.comboHits = f64(i64(a.comboHits + 1) % i64(3))
		if a.comboHits == 0 {
			heal(w, a, amount(w, a, a, a.field_Third_hit_heal), t, 1)
		}
	}
	if h == id_drongo && spell != 0 {
		burn(w, b, id_drongo, amount(w, a, b, a.passive), t, 3, PHYSICAL)
		if slot == ULTIMATE {
			rend(w, b, t, f64(0.3), 4)
		}
		if slot == ULTIMATE || slot == ALTERNATE {
			erupt(w, a, b, t, a.radShot)
		}
	}
	if h == id_kallari && a.deaths <= t {
		a.deaths = t + 10
		schedule(w, a, 0, id_death_mark, t + f64(3.5))
	}
	if h == id_kira && (slot == BASIC || slot == ALTERNATE) {
		raven(w, a, b, t)
	}
	if h == id_kwang && spell != 0 {
		a.energy = min(3, (a.energyUntil > t ? a.energy : 0) + 1)
		a.energyUntil = t + 4
	}
	if h == id_revenant && slot != SECONDARY && a.scarUntil > t && a.scar != 0 {
		a.scar -= 1
		if a.scar == 0 {
			control(w, a, b, t, id_root, f64(1.2))
		}
		hit(w, a, b, amount(w, a, b, a.field_Orb_or_one_mark_stack), PHYSICAL, t)
	}
	if h == id_shinbi && spell != 0 && slot != ULTIMATE {
		track(w, a, t)
	}
	if h == id_terra && slot != ULTIMATE {
		a.hersir = min(5, a.hersir + 1)
	}
	if h == id_twinblast && a.rank[SECONDARY] != 0 {
		refundSkill(w, a, SECONDARY, t, f64(0.07) + f64(0.01) * a.rank[SECONDARY])
	}
	if h == id_valmont && (slot == BASIC || slot == SECONDARY) && a.lilithAt <= t {
		a.lilithAt = t + f64(100) / a.attackSpeed
		hit(w, a, b, amount(w, a, b, a.passive), MAGICAL, t)
	}
	if h == id_wukong && spell != 0 {
		hair(w, a)
	}
	if h == id_zarus {
		a.gladiator = min(8, a.gladiator + 1)
		a.gladiatorUntil = t + 5
	}
}

erupt :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64) {
	n: f64
	if j == 0 || a.radShot != j {
		return
	}
	a.radShot = 0
	n = a.radCount
	a.radCount = 0
	if b.hp == 0 {
		return
	}
	hit(w, a, b, amount(w, a, b, a.field_Each_stack) * n, PHYSICAL, t)
	if b.hp != 0 {
		burn(w, b, id_irradiated, n * amount(w, a, b, a.passive), t, 3, PHYSICAL, infinity())
	}
}

gainFDA :: proc "contextless" (w: ^World, a: ^Actor, stacks: f64) {
	initial, power: f64
	initial = a.cond_fda
	a.fda += stacks
	power = floor((initial + a.fda) / 6) - floor(initial / 6)
	if power > a.fdaPower {
		a.heroMagic += power - a.fdaPower
		a.fdaPower = power
	}
}

heroBasic :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, crit: f64, damage: f64) {
	bonus, charged, damaged, h, i, landed, lost, n: f64
	h = a.hero
	if h == id_mourn && a.extractAt <= t {
		a.extractAt = t + 14 - f64(0.3) * 17
		landed = (damage > 0 ? 1.0 : 0.0)
		if b.hp != 0 && hit(w, a, b, amount(w, a, b, a.field_Empowered_strike), MAGICAL, t) > 0 {
			landed = 1
		}
		if landed != 0 {
			heal(w, a, amount(w, a, a, a.field_Healing), t, 1)
		}
	}
	if h == id_boris {
		if f64(i64(a.shots) % i64(2)) == 0 {
			canister(w, a, t)
		}
		if a.cellsUntil > t {
			heal(w, a, a.cells * (1 + f64(0.25) * 17), t, 1)
			if a.cells == 4 {
				hit(w, a, b, amount(w, a, b, a.passive), MAGICAL, t)
				heal(w, a, 21, t, 1)
			}
		}
	}
	if h == id_crunch && a.punch != 0 {
		a.punch = 0
		lost = hit(w, a, b, amount(w, a, b, a.passive), MAGICAL, t)
		if lost != 0 && a.aug == id_combo_crunch && a.cond_augment_crunch_combo_crunch == 0 {
			a.crossStacks = min(4, (a.crossUntil > t ? a.crossStacks : 0) + 1)
			a.crossUntil = t + 3
		}
		reduceAll(w, a, t, 1)
	}
	if h == id_drongo {
		if crit != 0 {
			burn(w, b, id_drongo, amount(w, a, b, a.passive), t, 3, PHYSICAL)
		}
		if a.radsUntil > t {
			a.radCount += 1
			a.radShot = schedule(w, a, 0, id_rad_shot, t + f64(1.5))
		}
	}
	if a.aug == id_imperial_duelist && b.hp > 0 {
		b.duelistUntil = t + 3
	}
	if h == id_gadget && a.mine != 0 && a.v1[int(a.mine)] == 0 {
		a.v1[int(a.mine)] = 1
		if a.aug == id_blast_zone {
			gainFDA(w, a, 3)
		}
	}
	if h == id_gideon {
		hit(w, a, b, amount(w, a, b, a.field_On_hit_bonus) + f64(0.02) * (a.portalUntil > t ? a.portalMana : 0), MAGICAL, t)
		if a.tetherUntil > t {
			a.tetherUntil = 0
			burn(w, b, id_tether, amount(w, a, b, a.passive), t, f64(2.1), MAGICAL)
			schedule(w, a, 0, id_tether, t + f64(2.1))
		}
	}
	if h == id_greystone && a.flameUntil > t {
		bonus = amount(w, a, b, a.flameRow)
		if a.aug == id_tainted_oath {
			b.oathUntil = t + f64(4.5)
		}
		a.flameUntil = 0
		hit(w, a, b, bonus, PHYSICAL, t)
	}
	if h == id_howitzer && a.aug == id_sniper_shells && a.cond_augment_howitzer_sniper_shells == 0 {
		a.shells = min(5, (a.shellsUntil > t ? a.shells : 0) + 1)
		a.shellsUntil = t + f64(4.5)
	}
	if h == id_iggy_scorch {
		a.slick = min(5, (a.slickUntil > t ? a.slick : 0) + 1)
		a.slickUntil = t + 3
		slow(w, b, t, f64(0.025) * a.slick, 3)
	}
	if h == id_ikra {
		if a.pop != 0 {
			pop(w, a, b, t, a.pop)
		}
		if (a.eternal == id_marrow || a.eternal == id_vermis || a.eternal == id_weald) {
			hit(w, a, b, amount(w, a, b, a.field_Harbinger_on_hit), MAGICAL, t)
			if a.cd[ALTERNATE] > t {
				a.cd[ALTERNATE] = max(t, a.cd[ALTERNATE] - f64(0.5))
			}
		}
	}
	if h == id_kwang && a.energyUntil > t {
		damaged = (hit(w, a, b, amount(w, a, b, a.passive), MAGICAL, t) > 0 ? 1.0 : 0.0)
		a.energyUntil = 0
		if damaged != 0 {
			refund(w, a, t, 0, a.energy * (a.aug == id_slayer_of_the_heavens ? f64(0.625) : f64(0.5)))
		}
	}
	if h == id_neon && a.followUp > t {
		a.followUp = 0
		hit(w, a, b, amount(w, a, b, a.field_Dash_follow_up), MAGICAL, t)
		slow(w, b, t, f64(0.3), 1)
	}
	if a.cindaraUntil > t {
		a.cindaraUntil = 0
		a.mana = min(a.maxMana, a.mana + 50)
		hit(w, a, b, amount(w, a, b, a.field_Empowered_Cindara_bonus), PHYSICAL, t)
	}
	if h == id_serath || h == id_lt_belica {
		hit(w, a, b, amount(w, a, b, a.field_On_hit_bonus) * (h == id_lt_belica ? 3 * f64(0.36) : 1), MAGICAL, t)
	}
	if h == id_serath && a.wingsUntil > t {
		burn(w, b, id_wings, amount(w, a, b, a.field_Burn), t, 2, TRUE_DAMAGE)
	}
	if h == id_shinbi {
		charged = (a.wolfAt <= t ? 1.0 : 0.0)
		if charged != 0 {
			a.mana = min(a.maxMana, a.mana + 14 + 6 * 18)
			track(w, a, t)
			a.wolfAt = t + 10 - f64(0.4) * 17
		}
		hit(w, a, b, amount(w, a, b, a.passive) * (charged != 0 ? f64(2.5) : 1), MAGICAL, t)
	}
	if h == id_sparrow && a.quiverUntil > t {
		a.followCount = f64(i64(a.followCount + 1) % i64(2))
		if a.followCount == 0 {
			hit(w, a, b, amount(w, a, b, a.field_Extra_damage), PHYSICAL, t)
		}
	}
	if h == id_wukong {
		if a.clones != 0 && b.hp != 0 {
			n = amount(w, a, b, a.field_Clone_hit)
			for i = 0; i < a.clones; i += 1 {
				if b.hp != 0 && dist(w, a.cloneX[int(i)], a.cloneY[int(i)], b.x, b.y) <= a.attackReach {
					hit(w, a, b, n, PHYSICAL, t)
				}
			}
		}
		if damage != 0 {
			hair(w, a)
		}
	}
	if h == id_yin {
		a.storm = min(6, (a.stormUntil > t ? a.storm : 0) + 1)
		a.stormUntil = t + 3
		if a.rank[SECONDARY] != 0 && f64(i64(a.shots) % i64(3)) == 0 {
			hit(w, a, b, amount(w, a, b, a.field_Third_attack_bonus), PHYSICAL, t)
			heal(w, a, amount(w, a, b, a.field_Third_attack_heal), t, 1)
		}
	}
}

assassinMovement :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	factor, i: f64
	if a.hero == id_feng_mao && a.rank[PRIMARY] != 0 {
		return 1 + amount(w, a, a, a.field_Passive_movement_speed____) / 100 * (a.parryUntil > t ? 2 : 1)
	}
	factor = 1
	for i = 0; i < a.blood; i += 1 {
		if a.bloodTimes[int(i)] > t {
			factor += f64(0.05)
		}
	}
	return factor
}

heroTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, dt: f64) {
	h, i, n, total: f64
	if a.fury != 0 && b.hp == 0 {
		finishFury(w, a, b, t)
	}
	if a.visageUntil != 0 {
		collectVisage(w, a, t)
	}
	i = a.clones
	for i != 0 {
		i -= 1
		a.cloneX[int(i)] = i != 0 ? a.cloneX[int(i - 1)] : a.x
		a.cloneY[int(i)] = i != 0 ? a.cloneY[int(i - 1)] : a.y
	}
	if a.hero == id_bayle && a.hp < a.maxHp * f64(0.35) && (a.aug == id_frenzied_fighter ||
		a.berserkReady <= t) {
		a.berserkUntil = t + 7
		a.berserkReady = t + 20
	}
	if a.recoveries != 0 {
		total = 0
		n = total
		for i = 0; i < a.recoveries; i += 1 {
			if t <= a.healingTimes[int(i)] {
				total += a.healingRates[int(i)] * dt
			}
			if t < a.healingTimes[int(i)] {
				a.healingTimes[int(n)] = a.healingTimes[int(i)]
				a.healingRates[int(n)] = a.healingRates[int(i)]
				n += 1
			}
		}
		a.recoveries = n
		heal(w, a, total, t, 1)
	}
	if a.aug == id_masterful_mimicry {
		if a.hairAt == 0 {
			a.hairAt = f64(5.5)
		}
		if t >= a.hairAt {
			a.hairAt += f64(5.5)
			hair(w, a)
		}
	}
	n = 0
	for i = 0; i < a.maxChanges; i += 1 {
		if a.changeAt[int(i)] > t {
			a.changeAt[int(n)] = a.changeAt[int(i)]
			a.changeValue[int(n)] = a.changeValue[int(i)]
			n += 1
		} else {
			a.maxHp += a.changeValue[int(i)]
			a.hp = min(a.hp, a.maxHp)
		}
	}
	a.maxChanges = n
	if a.howlUntil != 0 && a.howlUntil <= t {
		heal(w, a, a.howlLoss * a.howlRatio, t, 1)
		a.howlPower = 0
		a.howlUntil = a.howlPower
	}
	a.heroPower = a.howlPower + a.coliseum
	a.heroMagic = a.fdaPower + a.stasisPower
	n = 0
	for i = 0; i < a.expiries; i += 1 {
		if a.expiryTime[int(i)] > t {
			a.expiryTime[int(n)] = a.expiryTime[int(i)]
			a.expiryPower[int(n)] = a.expiryPower[int(i)]
			a.expiryMagic[int(n)] = a.expiryMagic[int(i)]
			a.heroPower += a.expiryPower[int(i)]
			a.heroMagic += a.expiryMagic[int(i)]
			n += 1
		}
	}
	a.expiries = n
	h = a.hero
	if a.rumblePower != 0 {
		a.heroPower += amount(w, a, a, a.rumblePower)
	}
	if h == id_feng_mao && a.rank[PRIMARY] != 0 {
		a.heroPower += amount(w, a, a, a.field_Passive_physical_power) * (a.parryUntil > t ? 2 : 1)
	}
	if a.kiraUntil > t {
		a.heroPower += a.glide * amount(w, a, a, a.field_Physical_power_per_stack)
	}
	if a.gladiator != 0 {
		if a.gladiatorUntil <= t {
			a.gladiator -= 1
			a.gladiatorUntil = t + 1
			heal(w, a, amount(w, a, a, a.field_Healing_per_consumed_stack), t, 1)
		}
		a.heroPower += a.ad * a.gladiator * (a.arenaUntil > t ? f64(0.02) : f64(0.01))
	}
	if h == id_steel && a.steelAt <= t {
		for i = 0; i < a.shields; i += 1 {
			if a.shieldType[int(i)] == id_steel {
				return
			}
		}
		protect(w, a, amount(w, a, a, a.field_Passive_shield), infinity(), t, id_steel)
	}
}

boost :: proc "contextless" (w: ^World, a: ^Actor, t: f64, x: f64, y: f64) {
	if a.hp != 0 && dist(w, a.x, a.y, x, y) <= 1500 {
		a.rallyUntil = t + f64(0.25)
		a.rallySpeed = 10 + 4 * a.rank[SECONDARY]
		a.rallySelf = 1
	}
}

rally :: proc "contextless" (w: ^World, a: ^Actor, t: f64, x: f64, y: f64) {
	j: f64
	if a.rank[SECONDARY] != 0 {
		boost(w, a, t, x, y)
		j = schedule(w, a, 0, id_rally, t + f64(0.25), 31, f64(0.25))
		eventPoint(w, a, j, x, y)
	}
}

collectVisage :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	i: f64
	if a.hp == 0 || a.hidden > t || a.airborne > t || a.stasis != 0 {
		return
	}
	if a.visageUntil <= t {
		a.visageUntil = 0
		return
	}
	if dist(w, a.x, a.y, a.visageX, a.visageY) > a.attackReach {
		return
	}
	a.visageUntil = 0
	for i = 0; i < 3; i += 1 {
		refundSkill(w, a, i, t, a.value[int(a.passive)] / 100)
	}
	if a.aug == id_vital_resonance && a.hp < a.maxHp {
		heal(w, a, amount(w, a, a, a.field_Healing_per_visage), t, 1)
	}
	if a.rank[ULTIMATE] != 0 {
		a.freeHeresies += 1
	}
}

heroTakedown :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	h, i, j: f64
	h = a.hero
	if h == id_gadget {
		gainFDA(w, a, 20)
	}
	if h == id_the_fey {
		speed(w, a, t, f64(0.3), 3)
		if a.rank[ALTERNATE] != 0 {
			a.blooms = 1
			a.bloomX = b.x
			a.bloomY = b.y
			a.bloomAt = t
		}
	}
	if a.aug == id_press_the_advantage {
		rally(w, a, t, b.x, b.y)
	}
	if a.aug == id_blood_well {
		j = schedule(w, a, 0, id_blood_well, t + f64(0.25), 480, f64(0.25))
		a.v1[int(j)] = 18
		eventPoint(w, a, j, b.x, b.y)
	}
	if a.aug == id_execution_mandate {
		for i = 0; i < 3; i += 1 {
			refundSkill(w, a, i, t, f64(0.4))
		}
	}
	if a.aug == id_flow_state && refundSlot(w, a, t, SECONDARY, 1) {
		a.resets += 1
	}
	if a.aug == id_endless_hunt {
		if refund(w, a, t, 1) {
			a.resets += 1
		}
		a.penetration += 1
		a.flatP += 1
	}
	if h == id_feng_mao {
		refundSkill(w, a, ALTERNATE, t, f64(0.8))
		if a.shatter != 0 {
			a.shatterUntil = t + 14
		}
		if a.aug == id_ichorous_glaive {
			heal(w, a, a.shatter != 0 ? amount(w, a, a, a.field_Execution_heal) : amount(w, a, a, a.field_Ordinary_kill), t, 1)
		}
	}
	if (h == id_kira || h == id_wraith) {
		a.cd[SECONDARY] = t
	}
	if a.aug == id_prosperous_path && a.form != 0 && a.hp < a.maxHp {
		heal(w, a, amount(w, a, a, a.field_Spirit_stance_kill), t, 1)
	}
	if h == id_valmont {
		a.mana = min(a.maxMana, a.mana + 33 + a.maxMana * f64(0.35))
	}
	if h == id_zarus && a.arenaUntil > t {
		a.coliseum += 2 + 3 * a.rank[ULTIMATE]
	}
	if h == id_scarlett {
		a.mana = min(a.maxMana, a.mana + 100)
	}
	if h == id_serath {
		a.visageUntil = t + 10
		a.visageX = b.x
		a.visageY = b.y
		collectVisage(w, a, t)
	}
}

heroEvent :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, tag: f64) -> bool {
	if tag == id_rally {
		boost(w, a, t, a.ex[int(j)], a.ey[int(j)])
	} else if tag == id_blood_well {
		if dist(w, a.x, a.y, a.ex[int(j)], a.ey[int(j)]) <= 250 {
			heal(w, a, amount(w, a, a, a.field_Health_per_pool_charge), t, 1)
			a.mana = min(a.maxMana, a.mana + amount(w, a, a, a.field_Mana_per_pool_charge))
			a.v1[int(j)] -= 1
			return a.v1[int(j)] > 0
		}
	} else if tag == id_rad_shot {
		erupt(w, a, b, t, j)
	} else if tag == id_death_mark {
		if b.hp != 0 {
			hit(w, a, b, amount(w, a, b, a.passive), TRUE_DAMAGE, t)
		}
	} else if tag == id_tether {
		if b.hp != 0 && gap(w, a, b) <= 1600 {
			control(w, a, b, t, id_root, f64(1.25))
		}
	} else {
		w.fault = id_unknown_event
	}
	return true
}
