package duels

// cc.js and cc-buffering.js distinguish a channel that can be cancelled
// from a buffered cast that still resolves during control. A stasis
// event is handled independently by the timeline.

immobilized :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> bool {
	return a.ccUntil > t || a.rootUntil > t
}

unstoppable :: proc "contextless" (w: ^World, a: ^Actor, until: f64) {
	a.channelUntil = until
	a.rushUntil = a.channelUntil
	a.immuneUntil = max(a.immuneUntil, until)
}

beginChannel :: proc "contextless" (w: ^World, a: ^Actor, until: f64, tag: f64) {
	a.channelEnd = until
	a.channelUntil = a.channelEnd
	a.channel = tag
}

interrupt :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) -> bool {
	k: f64
	k = a.channel
	if k == 0 || a.channelEnd < t || a.channelUntil < t {
		return false
	}
	a.channel = 0
	a.channelUntil = t
	if k > 0 {
		a.cancelled[int(k)] = 1
		if a.event[int(k)] == id_feast && b.feastHold != 0 {
			if b.ccUntil == b.feastHold {
				b.ccUntil = max(t, b.holdOther)
			}
			b.feastHold = 0
		}
		if a.event[int(k)] == id_skewer && a.v1[int(k)] != 0 {
			if b.ccUntil == a.v4[int(k)] {
				b.ccUntil = max(t, a.v2[int(k)])
			}
			if b.haltedUntil == a.v4[int(k)] {
				b.haltedUntil = max(t, a.v3[int(k)])
			}
		}
		if a.event[int(k)] == id_beguile {
			a.beguileUntil = t
		}
		if a.event[int(k)] == id_abduct {
			a.abductChargeUntil = t
			a.abductUntil = a.abductChargeUntil
			a.cd[ALTERNATE] = max(t, a.cd[ALTERNATE] - f64(0.5) * a.cooldown[ALTERNATE])
		}
	} else if a.hero == id_argus {
		stopShredder(w, a, t)
	} else if a.hero == id_morigesh {
		a.curseAt = 0
	} else if a.hero == id_yurei {
		a.soulstormUntil = 0
	} else if a.hero == id_phase {
		a.lance = 0
	} else if a.hero == id_narbash {
		releaseDrums(w, a, b, t)
	} else if a.hero == id_howitzer {
		a.hoverUntil = t
		a.barrage = 0
		a.howCharge = a.barrage
	}
	return true
}

durationFactor :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	i, rating: f64
	rating = a.tenacity + a.buffTenacity
	if a.crest == id_sanctification {
		for i = 0; i < a.shields; i += 1 {
			if a.shieldType[int(i)] == id_sanctified && a.shieldHp[int(i)] > 0 && a.shieldUntil[int(i)] > t {
				rating += 50
				break
			}
		}
	}
	if a.minor_brace != 0 && (a.braceUntil == 0 || t < a.braceUntil) {
		rating += 100
	}
	if a.repairUntil > t {
		rating += 20
	}
	if a.berserkUntil > t {
		rating += 40
	}
	if a.rampageUntil > t {
		rating += 25
	}
	if a.terraUntil > t {
		rating += a.terraTenacity
	}
	if a.minor_natural_resistance != 0 && a.hp < a.maxHp * f64(0.25) {
		rating += 400
	}
	if a.matrixAura != 0 {
		rating *= f64(0.5)
	}
	return f64(100) / (100 + rating)
}

canChain :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, s: f64, t: f64) -> bool {
	k, stop: f64
	k = a.control[int(s)]
	if a.stun[int(s)] == 0 && k == 0 || (k == id_cleanse || k == id_augment) {
		return true
	}
	stop = t + STEP + ceil(a.windup[int(s)] * 8) / 8
	if k == id_center && !(immobilized(w, b, t)) {
		return true
	}
	if b.ccUntil > stop {
		return false
	}
	if k == id_root {
		return b.rootUntil <= stop
	}
	if k == id_silence {
		return b.silenceUntil <= stop
	}
	return true
}

applyControl :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, k: f64, initial_d: f64, interrupts: f64 = 0, hasSlot: f64 = 1) -> bool {
	d := initial_d
	until: f64
	if k == 0 && d == 0 || immune(w, b, t) || b.stasis != 0 {
		return false
	}
	if k == id_cleanse || k == id_augment && a.aug != id_crushing_descent {
		return false
	}
	if k == id_center && !(immobilized(w, b, t)) {
		return false
	}
	if (k != id_suppress && k != id_restrain) {
		d *= durationFactor(w, b, t)
	}
	until = t + d
	if k == id_silence {
		b.silenceUntil = max(b.silenceUntil, until)
	} else if k == id_root {
		b.rootUntil = max(b.rootUntil, until)
	} else {
		if b.feastHold > t {
			b.holdOther = max(b.holdOther, until)
		}
		b.ccUntil = max(b.ccUntil, until)
		if k == id_restrain {
			b.restrainUntil = until
		}
	}
	if (k != id_root || interrupts != 0) && d > 0 {
		interrupt(w, b, a, t)
	}
	if a.hero == id_riktor && hasSlot != 0 {
		b.haltedUntil = max(b.haltedUntil, until)
	}
	return k != id_silence
}

applySkill :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, s: f64, interrupts: f64 = 0) -> bool {
	d, k: f64
	k = a.control[int(s)]
	d = a.duration[int(s)]
	if k == id_distance {
		d = a.stun[int(s)] + (d - a.stun[int(s)]) * min(1, gap(w, a, b) / a.maxRange[int(s)])
	}
	return applyControl(w, a, b, t, k, d, interrupts)
}

clearControl :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	a.feastHold = 0
	a.ccUntil = a.restrainUntil > t ? a.restrainUntil : 0
	a.ground = 0
	a.lanceSlowUntil = a.ground
	a.slowUntil = a.lanceSlowUntil
	a.haltedUntil = a.slowUntil
	a.rootUntil = a.haltedUntil
	a.silenceUntil = a.rootUntil
}

cleanse :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	clearControl(w, a, t)
	clearDebuff(w, a)
	a.tearUntil = 0
	a.chilledUntil = a.tearUntil
	a.savageShredUntil = a.chilledUntil
	a.shredUntil = a.savageShredUntil
	a.buckshotUntil = a.shredUntil
	a.mawUntil = a.buckshotUntil
	a.duelistUntil = a.mawUntil
	a.dynamoUntil = 0
	a.lens = a.dynamoUntil
	a.magnifyUntil = a.lens
	a.corrodeUntil = a.magnifyUntil
	a.rustUntil = a.corrodeUntil
	a.breach = a.rustUntil
	a.blight = a.breach
}

thresholdCleanse :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if a.hp > 0 && a.hp < a.maxHp * f64(0.25) && a.resistanceReady <= t && a.minor_natural_resistance != 0 {
		clearControl(w, a, t)
		a.resistanceReady = t + 20
	}
}

trackControl :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	lockValue, partial: f64
	if a.haltedUntil > t {
		pauseCooldowns(w, a, t, min(STEP, a.haltedUntil - t))
	}
	lockValue = a.ccUntil > t ? min(STEP, a.ccUntil - t) : 0
	if lockValue != 0 {
		a.disabled += lockValue
		a.chain += lockValue
		a.longestCC = max(a.longestCC, a.chain)
	}
	if lockValue < STEP {
		a.chain = 0
	}
	if a.rootUntil > t || a.silenceUntil > t {
		partial = min(STEP, max(a.rootUntil, a.silenceUntil) - t)
		a.interrupted += max(0, partial - lockValue)
	}
}

immobilize :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if a.replicaReady > t {
		a.replicaReady = max(t, a.replicaReady - 4)
	}
	itemControl(w, a, b, t)
	if a.minor_crush != 0 && a.majorReady <= t {
		hit(w, a, b, f64(0.08) * b.maxHp, PHYSICAL, t)
		a.majorReady = t + 8
	}
	if a.minor_festering_wounds != 0 {
		b.blight = t + 3
	}
	if a.has_spectral_schematics != 0 {
		hit(w, a, b, (40 + f64(0.05) * b.hp) * a.itemFactor, MAGICAL, t)
	}
	if a.has_dynamo != 0 {
		b.dynamoUntil = t + f64(2.5)
	}
	if b.has_absolution != 0 && b.braveryReady <= t {
		b.braveryUntil = t + 3
		b.braveryReady = t + 45
	}
	if b.has_unbroken_will != 0 {
		b.undyingUntil = t + f64(2.5)
	}
	if b.hero == id_rampage {
		b.rampageUntil = t + 4
	}
	if b.minor_resonant_repair != 0 {
		b.repairUntil = t + 4
	}
}

control :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, k: f64, d: f64) {
	if applyControl(w, a, b, t, k, d) {
		immobilize(w, a, b, t)
	}
}

lock :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64, interrupts: f64 = 0) {
	if b.hp != 0 && !(blocked(w, a, b, t, c)) && applySkill(w, a, b, t, s, interrupts) {
		immobilize(w, a, b, t)
	}
}

wallCross :: proc "contextless" (w: ^World, b: ^Actor, x: f64, y: f64, xx: f64, yy: f64, t: f64) -> bool {
	dx, dy, f, u, v: f64
	if b.hp == 0 || b.wallUntil <= t {
		return false
	}
	u = (x - b.wallX) * b.wallDX + (y - b.wallY) * b.wallDY
	v = (xx - b.wallX) * b.wallDX + (yy - b.wallY) * b.wallDY
	if u * v > 0 || u == v {
		return false
	}
	f = u / (u - v)
	dx = x - b.wallX + f * (xx - x)
	dy = y - b.wallY + f * (yy - y)
	return dx * dx + dy * dy <= b.wallWidth * b.wallWidth
}

shieldBlocks :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, slot: f64) -> bool {
	if b.wallUntil <= t {
		return false
	}
	if slot == BASIC {
		if a.melee != 0 || a.beamUntil > t {
			return false
		}
	} else if slot != EFFECT {
		if !(slot == PRIMARY && (a.hero == id_argus || a.hero == id_drongo || a.hero == id_gadget ||
			a.hero == id_grim_exe || a.hero == id_howitzer || a.hero == id_morigesh || a.hero == id_skylar ||
			a.hero == id_zinx) || slot == ALTERNATE && (a.hero == id_dekker || a.hero == id_drongo ||
			a.hero == id_iggy_scorch || a.hero == id_kallari || a.hero == id_kira || a.hero == id_legion ||
			a.hero == id_muriel || a.hero == id_narbash) || slot == SECONDARY && a.hero == id_the_fey) {
			return false
		}
	}
	return wallCross(w, b, a.x, a.y, b.x, b.y, t)
}

blocked :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64) -> bool {
	ward: f64
	if b.flightUntil > t {
		return true
	}
	if a.blockedState[int(c)] != 0 {
		return a.blockedState[int(c)] == 1
	}
	ward = (b.has_mesmer != 0 || b.has_spellbreaker != 0 ? 1.0 : 0.0)
	if b.hero != id_grim_exe && ward == 0 && b.fengWard <= t {
		return false
	}
	a.blockedState[int(c)] = 1
	if b.fengWard > t {
		b.fengWard = 0
		if b.parryUntil <= t {
			b.heroPower += amount(w, b, b, b.field_Passive_physical_power)
		}
		b.parryUntil = t + 5
		return true
	}
	if b.hp != 0 && b.stasis == 0 {
		if b.energyShield > t {
			b.energyShield = 0
			b.mana += (b.maxMana - b.mana) * spellAmount(w, b, b, ALTERNATE) / 100
			if b.kind[int(row(w, b, ALTERNATE, 1))] == HEAL {
				heal(w, b, spellAmount(w, b, b, ALTERNATE, 1), t)
				b.restoreUntil = t + 2
			}
			return true
		}
		if ward != 0 && b.veilReady <= t {
			b.veilReady = t + 60
			return true
		}
	}
	a.blockedState[int(c)] = -1
	return false
}
