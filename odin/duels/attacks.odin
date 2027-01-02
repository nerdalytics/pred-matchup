package duels

mechadrive :: proc "contextless" (w: ^World, a: ^Actor, t: f64, on: f64) {
	if a.minor_mechadrive != 0 && refundSlot(w, a, t, SECONDARY, f64(0.1) * on) {
		a.refunds += 1
	}
}

onBasic :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, damage: f64, crit: f64, on: f64) {
	armor, i, n, scale: f64
	if a.eternal == id_vermis {
		n = 0
		for i = 0; i < a.combo; i += 1 {
			if a.vermisAt[int(i)] >= t - f64(2.5) {
				a.vermisAt[int(n)] = a.vermisAt[int(i)]
				n += 1
			}
		}
		a.vermisAt[int(n)] = t
		a.combo = n + 1
		if a.combo >= 3 {
			hit(w, a, b, 151 * on, PHYSICAL, t)
			a.procs += 1
			a.combo = 0
		}
	}
	if a.eternal == id_thraex {
		a.markUntil = t + 3
	}
	if a.eternal == id_krix && a.majorReady <= t {
		scale = a.melee != 0 ? 1 : f64(0.4)
		a.maxHp += 5 * scale
		n = max(f64(0.02) * a.maxHp, 60) * scale
		heal(w, a, hit(w, a, b, n, TRUE_DAMAGE, t), t)
		a.majorReady = t + 8 - 4
	}
	if a.minor_iron_will != 0 {
		heal(w, a, damage * (crit != 0 ? f64(0.06) : f64(0.03)), t)
	}
	mechadrive(w, a, t, on)
	if a.has_tainted_rounds != 0 {
		b.blight = max(b.blight, t + 3)
	}
	if b.has_tainted_guard != 0 {
		a.blight = max(a.blight, t + 3)
		armor = max(0, wearerArmor(w, b, a, t) - b.basePhysical)
		burn(w, a, id_thorns, (30 + f64(0.3) * armor) * b.itemFactor, t, 3, MAGICAL)
	}
	if a.hero == id_grux {
		burn(w, b, id_bleed, amount(w, a, b, a.passive), t, 5, PHYSICAL, 6)
		if a.hasteUntil > t {
			warlord(w, a, b, t)
		}
	}
	if a.hero == id_sparrow {
		relentless(w, a, b, t)
	}
	a.last = 1
	procHit(w, a, b, t)
}

stackAttacks :: proc "contextless" (w: ^World, a: ^Actor, t: f64, crit: f64) {
	active: f64
	active = (a.stackUntil > t ? 1.0 : 0.0)
	if a.has_dust_devil != 0 {
		a.dust = min(5, (active != 0 ? a.dust : 0) + (crit != 0 ? 2 : 1))
	}
	if a.has_plasma_blade != 0 {
		a.plasma = min(5, (active != 0 ? a.plasma : 0) + 1)
	}
	a.stackUntil = t + 3
}

extraOnHit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, factor: f64 = 1, crit: f64 = 0, mode: f64 = 1) {
	damage: f64
	if b.hp == 0 {
		if mode < 2 {
			mechadrive(w, a, t, factor)
			triggerItems(w, a, b, t, BASIC, factor, crit, mode)
		}
		return
	}
	damage = hit(w, a, b, riders(w, a, b) * factor, PHYSICAL, t)
	onBasic(w, a, b, t, damage, crit, factor)
	triggerItems(w, a, b, t, BASIC, factor, crit, mode)
	stackAttacks(w, a, t, crit)
	blessBasic(w, a, b, t, basicHit(w, a, b), factor, factor)
}

onHit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, factor: f64 = 1, crit: f64 = 0) {
	extraOnHit(w, a, b, t, factor, crit, a.added[int(c)] != 0 ? 2 : 1)
	a.added[int(c)] = 1
}

heroSpeed :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	bonus, i: f64
	bonus = a.rallyUntil > t ? a.rallySpeed : 0
	if a.hero == id_mourn && a.extractAt <= t {
		bonus += 24
	}
	if a.berserkUntil > t {
		bonus += 15 + f64(4.5) * 17
	}
	if a.cellsUntil > t {
		bonus += a.cells * 16
	}
	if a.energyUntil > t {
		bonus += 45
	}
	if a.burstUntil > t {
		bonus += f64(0.2) * a.attackSpeed
	}
	for i = 0; i < a.wrath; i += 1 {
		if a.wrathTime[int(i)] > t {
			bonus += f64(0.75)
		}
	}
	if a.stormUntil > t {
		bonus += a.attackSpeed * a.storm * (f64(0.03) + f64(0.01) * 3)
	}
	return bonus
}

supportSpeed :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	stealValue: f64
	stealValue = a.gripUntil > t ? a.grip / a.attackSpeed : 0
	return (a.tinyTitanUntil > t ? 1 + a.tinyTitanSpeed : 1) * (1 + stealValue) * (a.consecratedUntil > t ? 1 + a.consecrated : 1) * (a.desecratedUntil > t ? 1 - a.desecrated : 1)
}

attackInterval :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) -> f64 {
	cap, chill, i, n, speedValue, stacks, total: f64
	if a.beamUntil > t {
		return f64(0.1)
	}
	cap = a.has_cursed_ring != 0 ? 4 : 3
	if a.unleashUntil > t {
		return f64(1) / cap
	}
	if (a.hero == id_eden || a.hero == id_revenant || a.hero == id_legion) {
		return f64(1) / a.attackRate / (a.rallySelf != 0 && a.rallyUntil > t ? 1 + a.rallySpeed / 100 : 1)
	}
	// Remove the preview speed multiplier before summing live bonuses.
	// Keep the original value for other mechanics that read attack speed.
	original := a.attackSpeed
	if a.fixedSpeed > 1 { a.attackSpeed /= a.fixedSpeed }
	defer a.attackSpeed = original
	speedValue = a.cycloneSpeed + a.buffSpeed + (a.hasteUntil > t ? a.haste : 0) + (a.stackUntil > t ? 3 * a.dust : 0)
	if a.fluxUntil > t {
		speedValue += a.fluxSpeed
	}
	if a.sentry != 0 {
		n = 0
		for i = 0; i < 4; i += 1 {
			if a.sentryTime[int(i)] > t {
				n += 1
			}
		}
		speedValue += n * (f64(3.5) + f64(2.5) * a.rank[SECONDARY])
	}
	if a.frostUntil > t && a.aug == id_frozen_fury {
		speedValue += 34
	}
	if a.hallowed > 0 {
		speedValue += 48
	}
	if a.minor_furor != 0 && t < 4 {
		speedValue += f64(0.175) * a.attackSpeed
	}
	speedValue = itemSpeed(w, a, t, speedValue) + heroSpeed(w, a, t)
	stacks = a.crossUntil > t ? f64(0.075) * a.crossStacks : (a.shellsUntil > t ? f64(0.04) * a.shells : 0)
	if a.aug == id_red_mist && a.fixedSpeed <= 1 {
		stacks = 0
		if b.hp != 0 && gap(w, a, b) <= 1800 {
			for i = 0; i < b.burns; i += 1 {
				if b.burnKey[int(i)] == id_bleed && b.burnUntil[int(i)] > t {
					stacks = f64(0.1)
				}
			}
		}
	}
	total = (a.attackSpeed + speedValue) * (a.fixedSpeed > 1 ? a.fixedSpeed : 1 + stacks)
	chill = a.chilledUntil > t ? f64(0.8) : 1
	return f64(1) / min(cap, total * blessSpeed(w, a, b, t) * supportSpeed(w, a, t) * chill / 100 / a.attackTime)
}

gunRange :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	if a.hero == id_murdock && f64(i64(a.shots) % i64(6)) == 5 {
		return a.attackReach + (a.aug == id_justices_reach ? 650 : 400)
	}
	if a.airAssault != 0 && a.hoverUntil > t {
		return a.attackReach + 100
	}
	if a.hero == id_grim_exe && a.mana >= 30 {
		return 1650
	}
	return a.attackReach
}

attackRange :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	if a.hallowed > 0 {
		return a.aug == id_hallowed_reverberation ? 1000 : 850
	}
	if a.lashUntil > t {
		return 1100
	}
	return gunRange(w, a, t)
}

pulsefire :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if b.hp == 0 || a.pulseReady > t {
		return
	}
	if a.pulseUntil <= t {
		a.pulseUntil = t + 4
		return
	}
	a.pulseReady = t + 8
	a.pulseUntil = 0
	hit(w, a, b, amount(w, a, b, a.passive), TRUE_DAMAGE, t)
	if a.aug == id_reboot_exe {
		refund(w, a, t, f64(0.25))
	}
}

inverter :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, base: f64, f: f64) -> f64 {
	if a.mana >= 30 {
		a.mana -= 30
		return base + amount(w, a, b, a.field_Bonus_on_hit) * f
	}
	a.mana = min(a.maxMana, a.mana + 8)
	a.sentryTime[int(f64(i64(a.sentry) % i64(4)))] = t + 3
	a.sentry += 1
	return base
}

expireTomes :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	for a.tomes != 0 && a.tomeTime[0] <= t {
		a.tomes -= 1
		a.tomeTime[0] = a.tomeTime[1]
	}
}

storeTome :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	expireTomes(w, a, t)
	if a.tomes < 2 {
		a.tomeTime[int(a.tomes)] = t + 5
		a.tomes += 1
	}
}

releaseTome :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	expireTomes(w, a, t)
	if a.tomes != 0 {
		a.tomes -= 1
		a.tomeTime[0] = a.tomeTime[1]
		if b.hp != 0 {
			hit(w, a, b, amount(w, a, b, a.field_Small_tome), MAGICAL, t)
			refund(w, a, t, 0, 1)
		}
	}
}

windBarrier :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) -> bool {
	if b.whipUntil > t {
		hit(w, b, a, basicHit(w, a, b), PHYSICAL, t)
		if b.aug == id_energy_transfer {
			protect(w, b, spellAmount(w, b, b, ALTERNATE, 1), t + 3, t)
			speed(w, b, t, f64(0.2), 2)
		}
		return true
	}
	return b.galeUntil > t
}

basic :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	base, beam, cf, crit, damage, fourth, grim, normal, on, pair, raw, rider, triple, unleashed: f64
	if b.hp == 0 || b.stasis != 0 || b.stoneUntil > t || b.flightUntil > t {
		return
	}
	if a.melee == 0 && (shieldBlocks(w, a, b, t, BASIC) || windBarrier(w, a, b, t)) {
		return
	}
	if b.hero == id_greystone && b.deflectAt <= t {
		b.deflectAt = t + 15 - f64(0.6) * 17
		return
	}
	itemBasicReceived(w, b, t)
	a.shots += 1
	beam = (a.beamUntil > t ? 1.0 : 0.0)
	fourth = (a.hero == id_revenant && fourthRound(w, a) ? 1.0 : 0.0)
	crit = (beam == 0 && itemCrit(w, a, b, t, (fourth != 0 || rand(w) < chance(w, a, t) ? 1.0 : 0.0)) ? 1.0 : 0.0)
	unleashed = (a.unleashUntil > t ? 1.0 : 0.0)
	triple = (a.burstUntil > t ? 1.0 : 0.0)
	pair = (a.hero == id_twinblast && triple == 0 ? 1.0 : 0.0)
	normal = pair != 0 ? f64(0.55) : 1
	if a.hero == id_eden {
		normal = a.melee != 0 ? (f64(i64(a.shots - a.edenMeleeStart) % i64(5)) == 0 ? f64(0.95) : f64(0.32)) : f64(0.12)
	}
	on = triple != 0 ? f64(0.6) : (unleashed != 0 ? f64(0.65) : (beam != 0 ? f64(0.14) : normal))
	base = unleashed != 0 ? spellAmount(w, a, b, PRIMARY) : basicHit(w, a, b)
	cf = crit != 0 ? a.critMultiplier : 1
	raw = base * (triple != 0 ? f64(1.425) : 1) * cf
	if fourth != 0 {
		raw += (b.maxHp - b.hp) * (f64(0.05) + f64(0.01) * a.rank[ALTERNATE] + f64(0.0002) * a.ap)
		if a.aug == id_hellfire_blast {
			raw *= f64(1.07)
		}
		a.attackSlowUntil = t
		if a.minor_broken_wings == 0 {
			a.fourthSpeed = a.value[int(a.field_Fourth_shot_movement_speed____)] / 100
			a.fourthSpeedUntil = t + 2
		}
	}
	if a.hero == id_skylar {
		if beam != 0 {
			if t >= a.beamLast + 1 {
				a.beamStacks = 0
			}
			raw = spellAmount(w, a, b, ALTERNATE) * (1 + f64(0.0075) * a.beamStacks)
			a.beamStacks = min(30, a.beamStacks + 1)
			a.beamLast = t
		} else {
			raw += amount(w, a, b, a.field_Starfire_on_hit)
		}
	}
	grim = (a.hero == id_grim_exe ? 1.0 : 0.0)
	if grim != 0 {
		raw = inverter(w, a, b, t, raw, cf)
	}
	if a.hallowed > 0 {
		a.hallowed -= 1
		raw += amount(w, a, b, a.passive)
	}
	if a.hero == id_murdock && f64(i64(a.shots) % i64(6)) == 0 {
		raw += amount(w, a, b, a.passive)
	}
	rider = riders(w, a, b) * on
	damage = hit(w, a, b, raw, grim != 0 ? MAGICAL : PHYSICAL, t, BASIC, crit)
	if rider != 0 {
		hit(w, a, b, rider, PHYSICAL, t)
	}
	if a.tomes != 0 {
		releaseTome(w, a, b, t)
	}
	if grim != 0 && damage != 0 {
		pulsefire(w, a, b, t)
	}
	if a.hero == id_skylar && damage != 0 {
		missile(w, a, b, t)
	}
	if a.hero == id_aurora {
		auroraBasic(w, a, b, t, damage)
	}
	if a.hero == id_howitzer {
		howitzerBasic(w, a, b, t)
	}
	if a.hero == id_morigesh && damage != 0 {
		dagger(w, a, b, t)
	}
	onBasic(w, a, b, t, damage, crit, on)
	triggerItems(w, a, b, t, BASIC, on, crit)
	if pair == 0 {
		stackAttacks(w, a, t, crit)
	}
	if a.hero == id_khaimera {
		gainRage(w, a, t, 4)
		if a.unleashUntil > t {
			a.unleashLeft -= 1
			if a.unleashLeft == 0 {
				a.cd[PRIMARY] -= a.unleashUntil - t
				a.unleashUntil = 0
			}
		}
	}
	blessBasic(w, a, b, t, raw, on, pair != 0 ? 1 : on)
	if pair != 0 && b.hp != 0 && a.hp != 0 {
		hit(w, a, b, riders(w, a, b) * on, PHYSICAL, t)
		mechadrive(w, a, t, on)
		triggerItems(w, a, b, t, BASIC, on, crit, 3)
		blessBasic(w, a, b, t, raw, on, 0)
	}
	if pair != 0 {
		stackAttacks(w, a, t, crit)
	}
	if triple != 0 {
		a.burstUntil = 0
		extraOnHit(w, a, b, t, f64(0.6), crit, 2)
		extraOnHit(w, a, b, t, f64(0.6), crit, 2)
	}
	heroBasic(w, a, b, t, crit, damage)
}

shoot :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	interval, sentry: f64
	if a.next > t || a.melee != 0 && a.hallowed == 0 && elevated(w, b, t) {
		return
	}
	interval = attackInterval(w, a, b, t)
	if a.next <= t - STEP {
		a.next = interval < STEP ? t : t - STEP
	}
	for true {
		sentry = a.sentry
		a.attempts += 1
		a.attackSlow = a.penalty
		a.attackSlowUntil = t + a.penaltyTime
		if roll(w) {
			basic(w, a, b, t)
		} else if a.hallowed > 0 {
			a.hallowed -= 1
		}
		a.next += a.sentry == sentry ? interval : attackInterval(w, a, b, t)
		if !(interval > 0 && interval < STEP && a.next <= t && a.hp != 0 && b.hp != 0 && b.stasis == 0) {
			break
		}
	}
}
