package duels

// Movement for open-ground 1v1. Voluntary movement goes through the
// distance counters in base.odin. A forced displacement follows the
// same control and immunity rules as the JS movement code.

available :: proc "contextless" (w: ^World, a: ^Actor, slot: f64, t: f64) -> bool {
	return a.cd[int(slot)] <= t && a.enabled[int(a.form + slot)] != 0 && a.cost[int(a.form + slot)] <= a.mana
}

riplashReady :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> bool {
	return a.silenceUntil <= t && available(w, a, ALTERNATE, t)
}

enraged :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> bool {
	return a.cond_behemoth != 0 || a.behemothUntil > t
}

pounceReach :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	return enraged(w, a, t) ? 1485 : 900
}

slamReach :: proc "contextless" (w: ^World, a: ^Actor) -> f64 {
	return a.aug == id_colossal_crash ? 1430 : 1300
}

grabDelay :: proc "contextless" (w: ^World, d: f64) -> f64 {
	duration, reach: f64
	reach = min(1800, max(600, d))
	duration = f64(0.3) + f64(0.9) * (reach - 600) / 1200
	return ceil(duration / STEP - f64(1e-08)) * STEP
}

abductCharge :: proc "contextless" (w: ^World, d: f64) -> f64 {
	return ceil(min(1, max(0, (d - 875) / 875)) * 8) / 8
}

canExecute :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor) -> bool {
	return b.hp > 0 && b.hp < amount(w, a, b, a.field_Execute_threshold)
}

engageDistance :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	d, form, h, i, slot: f64
	h = a.hero
	if h == id_kallari && (available(w, a, SECONDARY, t) || available(w, a, ULTIMATE, t)) {
		return 900
	}
	if (h == id_boris || h == id_bayle) && available(w, a, ULTIMATE, t) {
		return h == id_boris ? 1500 : 900
	}
	if h == id_riktor && (a.riplashUntil > t || riplashReady(w, a, t)) {
		return 1925
	}
	if h == id_mourn && a.abductUntil > t {
		return 1750
	}
	if (h == id_mourn || h == id_adele) && available(w, a, ALTERNATE, t) {
		return h == id_mourn ? 1750 : 1300
	}
	if h == id_shinbi && available(w, a, PRIMARY, t) {
		return 1650
	}
	if h == id_akeron && a.cd[SECONDARY] <= t {
		return 1575
	}
	if h == id_eden && a.melee != 0 && a.cd[ALTERNATE] <= t {
		return 1300
	}
	if h == id_wukong {
		d = a.attackReach
		for i = 0; i < 2; i += 1 {
			form = 4 * i
			for slot = 0; slot < 3; slot += 1 {
				if a.type[int(slot + form)] == id_MOBILITY {
					if (form == a.form ? a.cd[int(slot)] : a.reserve[int(slot)]) <= t &&
						a.cost[int(form + slot)] <= a.mana {
						d = max(d, form != 0 ? 850 : 750)
					}
					break
				}
			}
		}
		return d
	}
	if h == id_feng_mao && a.cd[SECONDARY] <= t && a.cd[ALTERNATE] <= t {
		return 550
	}
	if h == id_countess && available(w, a, PRIMARY, t) {
		return 900 + STEP * a.speed
	}
	if h == id_feng_mao && available(w, a, ALTERNATE, t) {
		return 900
	}
	if h == id_steel {
		return available(w, a, ULTIMATE, t) ? slamReach(w, a) : (available(w, a, PRIMARY, t) ? 900 : a.attackReach)
	}
	if h == id_grux {
		return available(w, a, PRIMARY, t) ? 1800 : (available(w, a, SECONDARY, t) ? 1350 : a.attackReach)
	}
	if h == id_serath && available(w, a, SECONDARY, t) {
		return 1350
	}
	if (h == id_rampage || h == id_sevarog) && available(w, a, ALTERNATE, t) {
		return h == id_rampage ? pounceReach(w, a, t) : 900
	}
	if h == id_khaimera && a.cd[ALTERNATE] <= t {
		return a.aug == id_feral_ambush ? 1265 : 1150
	}
	if h == id_yurei && available(w, a, SECONDARY, t) {
		return 900
	}
	return attackRange(w, a, t)
}

approachBlackHole :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, pace: f64) -> bool {
	distance: f64
	if a.silenceUntil > t || !(available(w, a, ULTIMATE, t)) {
		return false
	}
	distance = gap(w, a, b)
	if a.cd[SECONDARY] <= t && a.ground == 0 && a.mana >= a.cost[SECONDARY] + a.cost[ULTIMATE] {
		if distance > 725 + 75 * a.rank[SECONDARY] {
			travel(w, a, b, pace)
		}
		return true
	}
	if a.portalUntil > t {
		travel(w, a, b, pace)
		return true
	}
	return distance <= 950
}

blink :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if a.hero == id_phase {
		a.mana -= 40
		a.phaseBlinkReady = t + 60
		a.phaseBlinkBuff = t + 3
	}
	blessDash(w, a, b, t)
	a.blinked = 1
}

attackPace :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	bonus, f, remaining: f64
	remaining = a.attackSlowUntil - (t - STEP)
	f = remaining > 0 ? min(1, remaining / STEP) : 0
	bonus = a.fourthSpeedUntil >= t ? a.fourthSpeed : 0
	return (1 + bonus) * (f != 0 ? 1 - a.attackSlow * f : 1)
}

move :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	canBlink, d, f, g, h, pace, r, v: f64
	if a.rootUntil > t || a.airborne > t || a.curseAt != 0 || a.rushUntil > t {
		return
	}
	if a.dashExitUntil > t && !(canExecute(w, a, b)) {
		return
	}
	if a.shadowRetreat > t && a.cd[PRIMARY] > t && a.cd[ALTERNATE] > t {
		return
	}
	h = a.hero
	if ((h == id_gideon || h == id_murdock || h == id_muriel) || a.obliteratorUntil > t) && a.channelUntil > t {
		return
	}
	canBlink = h == id_phase ? (a.mana >= 40 && a.phaseBlinkReady <= t ? 1.0 : 0.0) : (a.blinked == 0 && a.warpLock <= t ? 1.0 : 0.0)
	if canBlink != 0 && a.channelUntil <= t && a.ground == 0 && a.silenceUntil <= t {
		if a.melee != 0 && gap(w, a, b) > engageDistance(w, a, t) {
			travel(w, a, b, 700)
			blink(w, a, b, t)
		} else if a.melee == 0 && a.hp < a.maxHp * f64(0.3) {
			travel(w, a, b, -700)
			blink(w, a, b, t)
			a.hidden = t + f64(0.5)
			return
		}
	}
	v = a.speed + (a.arcaneUntil > t ? a.baseSpeed * f64(0.0175) * a.arcaneEngine : 0)
	pace = STEP * v * (a.braveryUntil > t ? f64(1.4) : 1) * (a.waltzUntil > t ? f64(1.35) : 1)
	pace *= itemMovement(w, a, t) * supportMove(w, a, t) * (1 + (a.strideUntil > t ? a.stride : 0))
	pace *= 1 + a.buffMove + (a.bootsUntil > t ? f64(0.1) * (a.bootsUntil - t) : 0)
	pace *= blessMove(w, a, t)
	if a.berserkUntil > t {
		pace *= f64(1.04) + f64(0.005) * 17
	}
	if a.surgeUntil > t {
		pace *= 1 + f64(0.1) * (a.surgeUntil - t)
	}
	if a.restoreUntil > t {
		pace *= 1 + f64(0.1) * (a.restoreUntil - t)
	}
	if a.soulstormUntil != 0 {
		pace *= f64(0.6)
	}
	if a.sirenUntil > t {
		pace *= 1 + f64(0.25) * (a.sirenUntil - t) / 4
	}
	if a.drums != 0 {
		pace *= f64(0.7)
	}
	if a.hoverUntil > t {
		pace *= a.hoverSpeed != 0 ? a.hoverSpeed : 1
	}
	if a.rage >= 50 {
		pace *= f64(1.08)
	}
	if a.fluxUntil > t || a.lanceSlowUntil > t {
		f = a.fluxUntil > t ? a.fluxMovement * (a.fluxUntil - t) / 8 : 0
		g = a.lanceSlowUntil > t && a.immuneUntil <= t ? a.lanceSlow * f64(0.03) : 0
		pace *= (1 + f) * (1 - g)
	}
	pace *= assassinMovement(w, a, t)
	if a.minor_broken_wings != 0 {
		pace = STEP * a.baseSpeed
	}
	if a.slowImmune == 0 && a.slowUntil > t && a.immuneUntil <= t {
		pace *= 1 - a.slow * (a.slowDuration != 0 ? (a.slowUntil - t) / a.slowDuration : 1)
	}
	pace *= attackPace(w, a, t)
	if a.swarmUntil > t {
		moveSwarm(w, a, b, t, pace)
		return
	}
	d = gap(w, a, b)
	if h == id_morigesh && available(w, a, ALTERNATE, t) && a.silenceUntil <= t && d > 1220 {
		travel(w, a, b, pace)
		return
	}
	if h == id_gideon && approachBlackHole(w, a, b, t, pace) {
		return
	}
	r = gunRange(w, a, t)
	if h == id_kira && a.channelUntil > t && areaHit(w, a, b, t, 800) {
		return
	}
	if d > r {
		travel(w, a, b, pace)
	} else if a.melee == 0 && pace > 0 && d < r * f64(0.9) {
		if b.melee == 0 && (b.attackReach > r || a.setupUntil > t) {
			return
		}
		travel(w, a, b, -min(pace, r * f64(0.9) - d))
	}
}

edenHeat :: proc "contextless" (w: ^World, a: ^Actor, t: f64, slot: f64, damage: f64, hits: f64 = 1) {
	base: f64
	if damage == 0 || slot == ULTIMATE {
		return
	}
	base = 20
	if slot == BASIC {
		base = a.melee != 0 ? 10 : damage
	}
	if slot == PRIMARY && a.melee != 0 {
		base = 6
	}
	a.heat = min(300, a.heat + hits * base * (1 + f64(0.65)))
	a.decayAt = t + f64(3.5)
}

swapCooldowns :: proc "contextless" (w: ^World, a: ^Actor, n: f64) {
	i, temp: f64
	for i = 0; i < n; i += 1 {
		temp = a.cd[int(i)]
		a.cd[int(i)] = a.reserve[int(i)]
		a.reserve[int(i)] = temp
	}
}

changeForm :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, d: f64) -> bool {
	canDash, close, dash: f64
	if a.cd[SECONDARY] > t || a.ccUntil > t || a.channelUntil > t || a.stasis != 0 {
		return false
	}
	canDash = (!(a.rootUntil > t || a.ground != 0 || elevated(w, b, t)) ? 1.0 : 0.0)
	dash = (canDash != 0 && d <= 1300 ? 1.0 : 0.0)
	if a.melee != 0 {
		if elevated(w, b, t) {
			return true
		}
		if d > a.attackReach {
			return !(dash != 0 && a.cd[ALTERNATE] <= t)
		}
		if a.heat >= 300 || a.cd[PRIMARY] <= t || dash != 0 && a.cd[ALTERNATE] <= t {
			return false
		}
		return a.hp >= f64(0.5) * a.maxHp || a.reserve[PRIMARY] <= t
	}
	if d > a.attackReach || elevated(w, b, t) || a.heat >= 300 || a.cd[PRIMARY] <= t {
		return false
	}
	if canDash != 0 && d <= 900 && a.cd[ALTERNATE] <= t {
		return false
	}
	close = (d <= a.rangeOther ? 1.0 : 0.0)
	if close != 0 && a.reserve[PRIMARY] <= t {
		return true
	}
	return dash != 0 && a.reserve[ALTERNATE] <= t && (close != 0 || a.support == 0 && a.hp >= f64(0.3) * a.maxHp)
}

shiftEden :: proc "contextless" (w: ^World, a: ^Actor) {
	temp: f64
	a.melee = (a.melee == 0 ? 1.0 : 0.0)
	a.form = 4 - a.form
	temp = a.ad
	a.ad = a.adOther
	a.adOther = temp
	temp = a.speed
	a.speed = a.speedOther
	a.speedOther = temp
	temp = a.attackReach
	a.attackReach = a.rangeOther
	a.rangeOther = temp
	temp = a.attackRate
	a.attackRate = a.rateOther
	a.rateOther = temp
	temp = a.penalty
	a.penalty = a.penaltyOther
	a.penaltyOther = temp
	temp = a.penaltyTime
	a.penaltyTime = a.penaltyTimeOther
	a.penaltyTimeOther = temp
	swapCooldowns(w, a, 2)
	if a.melee != 0 {
		a.edenMeleeStart = a.shots
	}
}
