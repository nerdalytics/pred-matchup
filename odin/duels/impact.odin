package duels

// Apply damage, shield absorption, health loss and triggered effects
// in the order used by combat-effects.js. A proc can cause another hit,
// including a lethal hit on the attacker, before this one returns.

heal :: proc "contextless" (w: ^World, a: ^Actor, initial_n: f64, t: f64, source: f64 = 0, ignore: f64 = 0) {
	n := initial_n
	penalty, restored: f64
	if a.hp <= 0 || n == 0 {
		return
	}
	if a.pact != 0 {
		updatePact(w, a, t)
		n *= 1 + f64(0.0025) * a.hunger
	}
	penalty = ignore == 0 && a.nullifiedUntil > t && a.blight <= t ? f64(0.45) : 0
	n *= (a.sentinelUntil > t ? 1 + a.sentinel : 1) * (1 - penalty)
	if a.has_void_helm != 0 {
		n *= f64(1.2)
	}
	if a.surgeHealingUntil > t {
		n *= 1 + f64(0.02) * a.surgeHealing
	}
	n *= blessAid(w, a, t, source)
	restored = min(a.maxHp - a.hp, n * (ignore != 0 ? 1 : (a.oathUntil > t ? f64(0.5) : (a.blight > t ? f64(0.55) : 1))))
	a.hp += restored
	a.healing += restored
}

shield :: proc "contextless" (w: ^World, a: ^Actor, n: f64, until: f64, tag: f64 = 0) {
	i: f64
	if a.hp > 0 && n > 0 {
		i = a.shields
		if !has_room(w, i, len(a.shieldHp)) { return }
		a.shieldHp[int(i)] = n
		a.shieldUntil[int(i)] = until
		a.shieldType[int(i)] = tag
		a.shields += 1
	}
}

protect :: proc "contextless" (w: ^World, a: ^Actor, initial_n: f64, until: f64, t: f64, tag: f64 = 0) {
	n := initial_n
	if a.hp <= 0 || n <= 0 {
		return
	}
	if a.sentinelUntil > t {
		n *= 1 + a.sentinel
	}
	n *= blessAid(w, a, t, 1)
	shield(w, a, n, until, tag)
}

shieldAmount :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	i, n: f64
	n = 0
	for i = 0; i < a.shields; i += 1 {
		if a.shieldUntil[int(i)] > t {
			n += a.shieldHp[int(i)]
		}
	}
	return n
}

expireShields :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	i, n: f64
	n = 0
	for i = 0; i < a.shields; i += 1 {
		if a.shieldUntil[int(i)] > t && a.shieldHp[int(i)] > 0 {
			a.shieldHp[int(n)] = a.shieldHp[int(i)]
			a.shieldUntil[int(n)] = a.shieldUntil[int(i)]
			a.shieldType[int(n)] = a.shieldType[int(i)]
			n += 1
		}
	}
	a.shields = n
}

healthLoss :: proc "contextless" (w: ^World, a: ^Actor, initial_n: f64) -> f64 {
	n := initial_n
	absorbed, i, loss: f64
	for i = 0; i < a.shields; i += 1 {
		absorbed = min(a.shieldHp[int(i)], n)
		a.shieldHp[int(i)] -= absorbed
		if a.shieldType[int(i)] == id_patina && a.shieldHp[int(i)] == 0 {
			a.patina = 0
		}
		if a.shieldType[int(i)] == id_reprisal {
			a.reprisal = a.shieldHp[int(i)]
		}
		n -= absorbed
	}
	loss = min(a.hp, n)
	a.hp -= loss
	return loss
}

vengeance :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	return a.vengeanceUntil > t ? a.vengeance : 0
}

multiplier :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, kind: f64, slot: f64) -> f64 {
	channel, f, guard, iron: f64
	if kind == TRUE_DAMAGE {
		return 1
	}
	f = (1 - a.weaken) * (1 - b.buffReduction)
	if a.fixedDuel != 0 || b.duelistUntil > t {
		f *= f64(1.05)
	}
	if b.fixedDuel != 0 || a.duelistUntil > t {
		f *= f64(0.95)
	}
	channel = (b.beguileUntil > t && b.channelUntil > t && b.ccUntil <= t && b.silenceUntil <= t ? 1.0 : 0.0)
	guard = b.guardUntil > t && b.channelUntil > t ? f64(0.25) : 1
	iron = b.ironResolveUntil > t ? 1 - b.ironResolve : 1
	f *= (b.tinyTitanUntil > t ? f64(1.45) : 1) * guard * iron * (channel != 0 ? f64(0.8) : 1)
	if b.cycleUntil > t && b.channelUntil > t {
		f *= 1 - b.cycleGuard
	}
	if a.tomeUntil > t {
		f *= 1 - a.tome
	}
	if b.awakenedUntil > t {
		f *= 1 - (f64(0.05) + f64(0.0075) * 17)
	}
	if b.vineUntil > t {
		f *= 1 - b.vineDefense
	}
	if b.barrierUntil > t {
		f *= 1 - b.barrierDefense
	}
	if b.swarmUntil > t {
		f *= 1 - b.swarmReduction
	}
	if a.phaseBlinkBuff > t {
		f *= f64(1.15)
	}
	if b.soulstormUntil > t {
		f *= 1 - b.soulstormReduction
	}
	f *= 1 + b.expose
	if kind == MAGICAL {
		f *= 1 + b.magicExpose
	}
	if b.minor_brace != 0 && b.braceUntil > t {
		f *= f64(0.9)
	}
	if a.minor_frost_snap != 0 && immobilized(w, b, t) {
		f *= f64(1.1)
	}
	if b.dynamoUntil > t {
		f *= f64(1.08)
	}
	if b.braveryUntil > t {
		f *= f64(0.75)
	}
	if a.minor_eviscerate != 0 && fraction(w, b) > f64(0.8) {
		f *= f64(1.15)
	}
	if a.minor_melting_point != 0 && b.physical > 125 {
		f *= f64(1.1)
	}
	if a.minor_the_tenth_seal != 0 && slot == ULTIMATE {
		f *= f64(1.05)
	}
	f *= a.xyris
	if a.vengeanceUntil > t {
		f *= 1 + f64(0.0075) * a.vengeance
	}
	if a.markUntil > t {
		f *= f64(1.03) + f64(0.004) * 18
	}
	if b.markUntil > t {
		f *= 1 - (f64(0.015) + f64(0.0035) * 18)
	}
	return f
}

fourthRound :: proc "contextless" (w: ^World, a: ^Actor) -> bool {
	return f64(i64(a.attempts != 0 ? a.attempts : a.shots) % i64(4)) == 0
}

targetArmor :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, kind: f64, slot: f64, t: f64, critical: f64 = 0, neutral: f64 = 0) -> f64 {
	n, start: f64
	start = kind == PHYSICAL ? b.physical : b.magical
	n = (start + blessArmor(w, b, a, kind, t) + b.mosh) * (1 + b.buffArmor)
	if b.aug == id_bolster_bearicade && b.cells == 4 && b.cellsUntil > t {
		n *= f64(1.15)
	}
	if b.mawUntil > t {
		n *= 1 - b.mawShred
	}
	if b.tearUntil > t {
		n *= 1 - f64(0.025) * b.tearStacks
	}
	if b.chilledUntil > t {
		n *= f64(0.85)
	}
	if b.undyingUntil > t {
		n *= f64(1.25)
	}
	if b.terraUntil > t {
		n += b.terraArmor
	}
	if b.rustUntil > t {
		n *= 1 - b.rust
	}
	if kind == PHYSICAL {
		if a.beamUntil > t && slot == BASIC {
			n -= max(0, n - b.basePhysical) * f64(0.25)
		}
		if a.aug == id_hellfire_blast && slot == BASIC && fourthRound(w, a) {
			n -= f64(0.3) * max(0, n - b.basePhysical)
		}
		if b.buckshotUntil > t {
			n *= f64(0.85)
		}
		if b.breach > t {
			n *= f64(0.65)
		}
		if b.lens > t {
			n *= f64(0.75)
		}
		if b.corrodeUntil > t {
			n *= 1 - f64(0.045) * b.corrode
		}
	} else {
		if b.magnifyUntil > t {
			n *= 1 - f64(0.06) * b.magnify
		}
		if b.shredUntil > t {
			n *= 1 - f64(0.035) * b.shredStacks
		}
		if a.hero == id_sevarog && a.hp > 0 && souls(w, a) >= 80 && gap(w, a, b) <= 500 {
			n *= f64(0.85)
		}
	}
	if b.contagionUntil > t {
		n += 5 + f64(0.08) * start
	}
	if b.infectedUntil > t {
		n -= 5 + f64(0.12) * max(0, start - (kind == PHYSICAL ? b.basePhysical : b.baseMagical))
	}
	if kind == PHYSICAL {
		if b.whirlUntil > t {
			n *= 1 - b.whirlShred
		}
		if b.rendUntil > t {
			n *= 1 - b.rend
		}
	} else if b.teslaUntil > t {
		n *= 1 - f64(0.04) * b.tesla
	}
	n = itemArmor(w, a, b, t, kind, n, slot, critical, neutral)
	if kind == PHYSICAL && b.savageShredUntil > t {
		n *= f64(0.65)
	}
	return n
}

wearerArmor :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) -> f64 {
	return targetArmor(w, b, a, PHYSICAL, EFFECT, t, 0, 1)
}

penetrated :: proc "contextless" (w: ^World, a: ^Actor, kind: f64, initial_n: f64) -> f64 {
	n := initial_n
	i: f64
	if kind == PHYSICAL {
		for i = 0; i < 5; i += 1 {
			n *= a.penP[int(i)]
		}
		return n - a.flatP
	}
	for i = 0; i < 5; i += 1 {
		n *= a.penM[int(i)]
	}
	return n - a.flatM
}

mitigation :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, kind: f64, slot: f64, t: f64, critical: f64) -> f64 {
	armor, diamond, net: f64
	if kind == TRUE_DAMAGE || a.hero == id_murdock && slot == ULTIMATE {
		return 1
	}
	armor = targetArmor(w, a, b, kind, slot, t, critical)
	net = penetrated(w, a, kind, armor)
	diamond = a.minor_diamond_tip != 0 ? f64(0.04) * a.finished * (kind == PHYSICAL ? a.flatP : a.flatM) : 0
	return f64(100) / (100 + max(0, net - diamond))
}

reflect :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, n: f64, t: f64) {
	reflected: f64
	if b.stoneUntil > t || b.stasis != 0 {
		return
	}
	reflected = healthLoss(w, b, n)
	if reflected != 0 {
		a.damage += reflected
		contribution(w, a, b, t)
		crestHit(w, a, b, t, TRUE_DAMAGE, EFFECT, reflected)
	}
}

shieldDamage :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, raw: f64, t: f64) -> f64 {
	after, power, rate, total: f64
	rate = ((a.has_astral_catalyst != 0 ? f64(0.4) : 0) + (a.has_demon_edge != 0 ? f64(0.45) : 0)) * a.itemFactor
	if rate == 0 {
		return 0
	}
	total = shieldAmount(w, b, t)
	if total == 0 {
		return 0
	}
	if a.has_demon_edge != 0 {
		a.demonicUntil = t + 2
	}
	power = raw * rate * blessFactor(w, a, b, t, MAGICAL, EFFECT) * multiplier(w, a, b, t, MAGICAL, EFFECT)
	after = power * mitigation(w, a, b, MAGICAL, EFFECT, t, 0)
	return min(total, itemImpact(w, a, b, t, MAGICAL, EFFECT, after, 0))
}

hit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, initial_raw: f64, kind: f64, t: f64, slot: f64 = EFFECT, initial_critical: f64 = 0, c: f64 = 0) -> f64 {
	raw := initial_raw
	critical := initial_critical
	blockedValue, f, incoming, lost, mitigated, power, remaining, soulKill: f64
	if raw == 0 || b.stoneUntil > t || b.hp <= 0 || b.stasis != 0 || b.flightUntil > t && slot != EFFECT {
		return 0
	}
	if b.pact != 0 {
		updatePact(w, b, t)
	}
	if a.aug == id_critical_override && slot < BASIC {
		f = critSpell(w, a, t, slot)
		raw *= f
		critical = (f > 1 ? 1.0 : 0.0)
	}
	if b.minor_brace != 0 && b.braceUntil == 0 {
		b.braceUntil = t + f64(2.5)
	}
	power = raw * blessFactor(w, a, b, t, kind, slot) * multiplier(w, a, b, t, kind, slot)
	if slot != EFFECT && b.minor_thick_hide != 0 {
		remaining = c != 0 ? a.hide[int(c)] : 23
		blockedValue = min(power, remaining)
		if c != 0 {
			a.hide[int(c)] = remaining - blockedValue
		}
		power -= blockedValue
	}
	mitigated = power * mitigation(w, a, b, kind, slot, t, critical)
	incoming = itemImpact(w, a, b, t, kind, slot, mitigated, critical)
	if incoming > 0 && b.shields != 0 {
		incoming += shieldDamage(w, a, b, raw, t)
	}
	if slot == BASIC && a.hero == id_adele {
		incoming += amount(w, a, b, a.basicRow[1]) * blessFactor(w, a, b, t, TRUE_DAMAGE, slot)
	}
	if incoming > 0 && b.hero == id_steel {
		b.steelAt = t + 10 - 3
	}
	lost = healthLoss(w, b, blessDelay(w, b, incoming, t, slot))
	soulKill = (b.hp == 0 && a.hero == id_sevarog && slot < BASIC ? 1.0 : 0.0)
	if lost != 0 {
		if a.hero == id_akeron {
			pactHit(w, a, t, slot, (b.hp == 0 ? 1.0 : 0.0))
		}
		if b.hero == id_akeron {
			pactHit(w, b, t, 6)
		}
		blessDamage(w, a, b, t, kind, lost)
	}
	a.damage += lost
	if a.hero == id_kira && lost != 0 && slot != EFFECT && slot != PRIMARY {
		a.vengeance = vengeance(w, a, t) + (slot == ALTERNATE ? 3 : 1)
		a.vengeanceUntil = t + f64(3.5)
	}
	thresholdCleanse(w, b, t)
	if b.buffReflect != 0 && a.hp > 0 {
		reflect(w, b, a, power * b.buffReflect, t)
	}
	if b.hp > 0 && a.has_vanquisher != 0 && fraction(w, b) < f64(0.05) {
		a.damage += b.hp
		b.hp = 0
	}
	if lost != 0 {
		if b.howlUntil > t {
			b.howlLoss += lost
		}
		if slot != EFFECT {
			supportDamage(w, a, b, t, slot)
		}
		heroDamage(w, a, b, t, slot, lost)
		if b.hp == 0 && b.reviveAt == 0 && b.revivalAt == 0 {
			supportRevive(w, b, a, t)
		}
		if b.revivalAt == 0 {
			itemDamage(w, a, b, t, kind, slot, lost)
		}
	}
	if (lost != 0 || b.hp == 0) && b.revivalAt == 0 {
		contribution(w, a, b, t)
	}
	if soulKill != 0 && b.takedownAt == t {
		gainSoul(w, a)
	}
	if lost != 0 || slot == BASIC {
		crestHit(w, a, b, t, kind, slot, lost)
	}
	heal(w, a, lost * drain(w, a, kind, slot, t), t)
	if lost != 0 && b.hero == id_sevarog && souls(w, b) >= 160 && living(w, a, t) && a.stoneUntil <= t &&
		gap(w, b, a) <= 500 {
		reflect(w, b, a, lost * f64(0.1), t)
	}
	if a.hero == id_eden && slot == BASIC {
		edenHeat(w, a, t, slot, lost)
	}
	return lost
}

contribution :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if b.hp == 0 {
		if b.channel != 0 {
			interrupt(w, b, a, t)
		}
		if b.takedownAt == t || supportRevive(w, b, a, t) {
			return
		}
		b.takedownAt = t
		itemDefeat(w, b, a, t)
	}
	if b.hp != 0 {
		return
	}
	if a.hero == id_skylar {
		a.explosionAt = t + f64(0.75)
		a.explosionX = b.x
		a.explosionY = b.y
	}
	if a.hp != 0 {
		heroTakedown(w, a, b, t)
		itemTakedown(w, a, b, t)
		blessTakedown(w, a, 1, t)
		if a.hero == id_murdock && a.cd[SECONDARY] > t {
			a.cd[SECONDARY] = t
			a.resets += 1
		}
		if a.aug == id_ritual_of_death && a.cd[ULTIMATE] > t {
			a.cd[ULTIMATE] = max(t, a.cd[ULTIMATE] - 20)
		}
		if a.beamUntil > t {
			a.beamUntil = t + 5
		}
	}
}

copyBurn :: proc "contextless" (w: ^World, a: ^Actor, i: f64, j: f64) {
	a.burnKey[int(i)] = a.burnKey[int(j)]
	a.burnType[int(i)] = a.burnType[int(j)]
	a.burnRate[int(i)] = a.burnRate[int(j)]
	a.burnUntil[int(i)] = a.burnUntil[int(j)]
}

burn :: proc "contextless" (w: ^World, a: ^Actor, key: f64, n: f64, t: f64, duration: f64, kind: f64, limit: f64 = 1) {
	count, first, i, j: f64
	if limit <= a.burns {
		count = 0
		first = -1
		for i = 0; i < a.burns; i += 1 {
			if a.burnKey[int(i)] == key {
				count += 1
				if first < 0 {
					first = i
				}
			}
		}
		if count >= limit {
			a.burns -= 1
			for i = first; i < a.burns; i += 1 {
				copyBurn(w, a, i, i + 1)
			}
		}
	}
	j = a.burns
	if !has_room(w, j, len(a.burnKey)) { return }
	a.burnKey[int(j)] = key
	a.burnType[int(j)] = kind
	a.burnRate[int(j)] = n / duration
	a.burnUntil[int(j)] = t + duration
	a.burns += 1
}

procHit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	blessRust(w, a, b, t)
	if a.has_basilisk != 0 || a.has_viper != 0 {
		b.corrode = b.corrodeUntil > t ? min(6, b.corrode + 1) : 1
		b.corrodeUntil = t + 3
	}
	if a.eternal == id_weald && fraction(w, b) < f64(0.3) && a.majorReady <= t {
		hit(w, a, b, (4 + floor(max(0, a.attackSpeed - a.baseAttackSpeed) / 30)) * 25, TRUE_DAMAGE, t)
		a.majorReady = t + 10
	}
}
