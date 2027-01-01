package duels

import "base:intrinsics"

phase :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	k: f64
	if s == ALTERNATE {
		return true
	}
	k = a.catalysts
	if !has_room(w, k, len(a.catalystHealth)) { return true }
	a.catalystHealth[int(k)] = amount(w, a, a, a.passive)
	a.catalystEnd[int(k)] = t + 3
	a.catalysts += 1
	if s == ULTIMATE {
		a.fluxUntil = t + 8
		a.fluxSpeed = spellAmount(w, a, a, s)
		a.fluxHaste = spellAmount(w, a, a, s, 1)
		// Kindred Surge uses max health at cast, before later Forticus stacks.
		a.fluxRegen = a.aug == id_kindred_surge ? f64(0.012) * a.maxHp : 0
		a.fluxMovement = a.aug == id_kindred_surge ? f64(0.45) : f64(0.35)
	}
	if s == SECONDARY {
		beginChannel(w, a, t + f64(2.5), -1)
		a.lance = c
		a.lanceStart = t
		a.lanceRoot = 0
		a.lanceTicks = a.lanceRoot
	}
	if s == PRIMARY && areaHit(w, a, b, t, 400) {
		if spellHit(w, a, b, t, c, spellAmount(w, a, b, s), MAGICAL) != 0 {
			spellEffects(w, a, b, t, s)
			if a.phaseBlinkReady > t + f64(2.5) {
				a.phaseBlinkReady = t + f64(2.5)
			}
		}
	}
	return true
}

lanceTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64) -> bool {
	if a.hp == 0 || a.stasis != 0 || a.ccUntil > t || a.silenceUntil > t || b.hp == 0 {
		return false
	}
	if t < a.lanceStart + (a.lanceTicks + 1) / 4 {
		return true
	}
	a.lanceTicks += 1
	if areaHit(w, a, b, t, a.aug == id_final_flash ? 1610 : 2300) && roll(w) && !(blocked(w, a, b, t, c)) {
		if spellHit(w, a, b, t, c, spellAmount(w, a, b, SECONDARY) / 10, MAGICAL) != 0 &&
			a.procced[int(c)] == 0 {
			spellEffects(w, a, b, t, SECONDARY)
			a.procced[int(c)] = 1
		}
		if a.lanceRoot == 0 && b.hp != 0 && b.immuneUntil <= t {
			b.lanceSlow = b.lanceSlowUntil > t ? b.lanceSlow + 1 : 1
			b.lanceSlowUntil = t + f64(0.6)
			if b.lanceSlow >= 8 {
				a.lanceRoot = 1
				b.lanceSlow = 0
				b.lanceSlowUntil = b.lanceSlow
				if applySkill(w, a, b, t, SECONDARY) {
					immobilize(w, a, b, t)
				}
			}
		}
	}
	return a.lanceTicks < 10
}

phaseUpkeep :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	i, n: f64
	if a.lance != 0 && !(lanceTick(w, a, b, t, a.lance)) {
		a.channel = 0
		a.lance = a.channel
		a.channelUntil = t
	}
	n = 0
	for i = 0; i < a.catalysts; i += 1 {
		if a.catalystEnd[int(i)] >= t {
			heal(w, a, a.catalystHealth[int(i)] * STEP / 3, t, 1)
		}
		if a.catalystEnd[int(i)] > t {
			a.catalystHealth[int(n)] = a.catalystHealth[int(i)]
			a.catalystEnd[int(n)] = a.catalystEnd[int(i)]
			n += 1
		}
	}
	a.catalysts = n
	if a.fluxUntil == 0 {
		return
	}
	if t <= a.fluxUntil {
		if a.fluxRegen != 0 {
			heal(w, a, a.fluxRegen * STEP, t, 1)
		}
		if a.haltedUntil <= t {
			for i = 0; i < 3; i += 1 {
				refundSlot(w, a, t, i, 0, STEP * a.fluxHaste / (100 + a.abilityHaste))
			}
		}
	}
	if t >= a.fluxUntil {
		a.fluxUntil = 0
	}
}

dissonance :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	a.explosionAt = 0
	if w.recovering == 0 && b.hp != 0 && b.stasis == 0 && dist(w, b.x, b.y, a.explosionX, a.explosionY) <= 450 {
		hit(w, a, b, 3 * amount(w, a, b, a.passive), PHYSICAL, t)
	}
}

missile :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	bonus, raw: f64
	if b.hp == 0 || a.airAssault == 0 || a.hoverUntil <= t || a.nextMissile > t {
		return
	}
	bonus = max(0, a.attackSpeed - a.baseAttackSpeed + (a.fluxUntil > t ? a.fluxSpeed : 0))
	if a.beamUntil > t {
		a.nextMissile = t + f64(0.5) / (1 + bonus / 100)
	}
	raw = spellAmount(w, a, b, SECONDARY)
	hit(w, a, b, raw, PHYSICAL, t)
	if a.aug == id_assault_mk_ii {
		hit(w, a, b, raw, PHYSICAL, t)
	}
}

skylarImpact :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, i: f64) {
	raw, s: f64
	if b.hp == 0 || b.stasis != 0 {
		return
	}
	s = a.castSlot[int(c)]
	raw = spellAmount(w, a, b, s, i)
	if i != 0 && row(w, a, s, 2) != 0 {
		raw += spellAmount(w, a, b, s, 2)
	}
	if spellHit(w, a, b, t, c, raw, PHYSICAL) != 0 {
		if a.procced[int(c)] == 0 {
			spellEffects(w, a, b, t, s)
			a.procced[int(c)] = 1
		}
		missile(w, a, b, t)
	}
}

grenadeTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	c: f64
	if t < a.grenadeAt {
		return
	}
	c = a.grenade
	a.grenade = 0
	if b.hp != 0 && b.stasis == 0 && !(blocked(w, a, b, t, c)) {
		skylarImpact(w, a, b, t, c, 1)
		if b.immuneUntil <= t {
			b.slow = f64(0.4) + f64(0.05) * a.rank[PRIMARY]
			b.slowDuration = 0
			b.slowUntil = t + f64(1.25)
		}
	}
}

skylar :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	if s == ALTERNATE {
		a.beamUntil = t + 5
		a.beamLast = t
		a.beamStacks = 0
	} else if s == SECONDARY {
		a.airAssault = 1
		a.hoverUntil = t + (a.aug == id_assault_mk_ii ? f64(4.25) : f64(3.75))
	} else if s == PRIMARY {
		if roll(w) && !(blocked(w, a, b, t, c)) {
			skylarImpact(w, a, b, t, c, 0)
			if a.aug == id_plasma_barrage {
				a.cd[PRIMARY] -= f64(3.5)
			}
			a.grenade = c
			a.grenadeAt = t + f64(0.75)
		}
	} else {
		repeat(w, a, c, id_atomiser, t, a.aug == id_atomised_artillery ? 3 : 1, f64(0.65), 1, f64(0.6))
	}
	return true
}

frostHit :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if a.hp == 0 {
		return
	}
	if a.frostUntil != 0 && a.frostUntil <= t {
		a.frost = 0
	}
	a.frost += 1
	if a.frost < 4 {
		return
	}
	if a.frostUntil <= t {
		a.frostStart = t
	}
	a.frostUntil = t + 3
}

auroraBasic :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, n: f64) {
	magical: f64
	magical = hit(w, a, b, amount(w, a, b, a.basicRow[1]), MAGICAL, t)
	if n != 0 || magical != 0 {
		frostHit(w, a, t)
	}
}

iceSlow :: proc "contextless" (w: ^World, b: ^Actor, t: f64, n: f64, d: f64) {
	if b.immuneUntil <= t {
		b.slow = n
		b.slowDuration = 0
		b.slowUntil = t + d
	}
}

iceStrike :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, i: f64) -> bool {
	s: f64
	s = a.castSlot[int(c)]
	if spellHit(w, a, b, t, c, spellAmount(w, a, b, s, i), MAGICAL) == 0 {
		return false
	}
	frostHit(w, a, t)
	if a.procced[int(c)] == 0 {
		a.procced[int(c)] = 1
		spellEffects(w, a, b, t, s)
	}
	return true
}

iceControl :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	if blocked(w, a, b, t, c) || !(applySkill(w, a, b, t, s)) {
		return false
	}
	immobilize(w, a, b, t)
	return true
}

ringCheck :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	delta, last: f64
	if a.ringHit != 0 || b.hp == 0 {
		return
	}
	delta = dist(w, a.ringX, a.ringY, b.x, b.y) - 540
	last = a.ringSeen != 0 ? a.ringLast : delta
	a.ringLast = delta
	a.ringSeen = 1
	if abs(delta) > 50 && last * delta > 0 {
		return
	}
	if !(vulnerable(w, b, t)) {
		return
	}
	a.ringHit = 1
	iceControl(w, a, b, t, a.ring, SECONDARY)
	iceStrike(w, a, b, t, a.ring, 0)
}

iceWave :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, i: f64) {
	d, dot: f64
	if !(living(w, b, t)) {
		return
	}
	d = dist(w, a.sweepX, a.sweepY, b.x, b.y)
	if d > 550 {
		return
	}
	dot = a.sweepDX * (b.x - a.sweepX) + a.sweepDY * (b.y - a.sweepY)
	if dot >= a.sweepAngle * d && iceStrike(w, a, b, t, c, i) {
		if i == 0 {
			iceSlow(w, b, t, f64(0.25) + f64(0.05) * a.rank[ALTERNATE], f64(1.25))
		}
		if a.aug == id_hypothermia {
			b.chilledUntil = t + 3
		}
	}
}

aurora :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	dx, dy: f64
	if s == ALTERNATE {
		if roll(w) {
			a.sweepX = a.x
			a.sweepY = a.y
			dx = b.x - a.x
			dy = b.y - a.y
			if dx == 0 && dy == 0 {
				dx = a.side != 0 ? -1 : 1
			}
			a.sweepDX = dx
			a.sweepDY = dy
			a.sweepAngle = f64(0.7071067811865476) * intrinsics.sqrt(dx * dx + dy * dy)
			iceWave(w, a, b, t, c, 0)
			a.iceEvents = c
			a.iceAt = t + f64(0.8)
		}
	} else if s == SECONDARY {
		a.ringX = a.x
		a.ringY = a.y
		a.ring = c
		a.ringUntil = t + f64(2.5)
		a.ringSeen = 0
		a.ringHit = a.ringSeen
		ringCheck(w, a, b, t)
	} else if s == ULTIMATE {
		if areaHit(w, a, b, t, 550) && !(blocked(w, a, b, t, c)) {
			iceSlow(w, b, t, f64(0.5), f64(1.5))
			b.iceEvents = c
			b.iceAt = t + f64(1.5)
			b.freezeStage = 0
		}
	} else {
		if a.kind[int(row(w, a, PRIMARY, 1))] == MAGICAL && areaHit(w, a, b, t, 150) {
			if !(blocked(w, a, b, t, c)) {
				control(w, a, b, t, id_root, f64(0.5))
			}
			iceStrike(w, a, b, t, c, 1)
		}
		travel(w, a, b, 900)
	}
	return true
}

auroraTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	c, end: f64
	if a.frost >= 4 {
		if t <= a.frostUntil && t > a.frostStart && a.stasis == 0 && areaHit(w, a, b, t, 550) {
			hit(w, a, b, amount(w, a, b, a.passive) * STEP, MAGICAL, t)
		}
		if t >= a.frostUntil {
			a.frostUntil = 0
			a.frost = a.frostUntil
		}
	}
	if a.ring != 0 {
		if t >= a.ringUntil {
			a.ring = 0
		} else {
			ringCheck(w, a, b, t)
		}
	}
	if a.iceEvents == 0 || a.iceAt > t {
		return
	}
	c = a.iceEvents
	a.iceEvents = 0
	if a.hero == id_aurora {
		iceWave(w, a, b, t, c, 1)
	} else if a.freezeStage == 0 {
		if a.hp != 0 && a.stasis == 0 {
			end = t + b.stun[ULTIMATE]
			a.iceAt = iceControl(w, b, a, t, c, ULTIMATE) ? min(a.ccUntil, end) : end
			a.iceEvents = c
			a.freezeStage = 1
		}
	} else if living(w, a, t) {
		if iceStrike(w, b, a, t, c, a.freezeStage - 1) && a.hp != 0 && a.freezeStage == 1 {
			iceSlow(w, a, t, f64(0.5), f64(0.5))
			a.iceAt = t + f64(0.5)
			a.iceEvents = c
			a.freezeStage = 2
		}
	}
}

howitzerBasic :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	manaValue: f64
	if a.salvoReady > t {
		return
	}
	a.salvoReady = t + 16 - f64(0.5) * 17
	manaValue = living(w, b, t) ? hit(w, a, b, amount(w, a, b, a.passive), MAGICAL, t) : 0
	a.mana = min(a.maxMana, a.mana + manaValue)
}

howDamage :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, portion: f64 = 1, i: f64 = 0) {
	s: f64
	s = a.castSlot[int(c)]
	if spellHit(w, a, b, t, c, portion * spellAmount(w, a, b, s, i), MAGICAL) != 0 && a.procced[int(c)] == 0 {
		a.procced[int(c)] = 1
		spellEffects(w, a, b, t, s)
	}
}

howExplosion :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64) {
	if !(blocked(w, a, b, t, c)) {
		howDamage(w, a, b, t, c, 1, a.mineTouched)
		a.mineTouched = 1
		iceSlow(w, b, t, f64(0.3) + f64(0.04) * (a.rank[ALTERNATE] - 1), f64(1.5))
	}
}

howitzer :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	i, x, y: f64
	a.salvoReady = max(t, a.salvoReady - 5)
	if s == ULTIMATE {
		a.hoverUntil = t + 4
		beginChannel(w, a, a.hoverUntil, -1)
		a.hoverSpeed = f64(0.8) + (a.aug == id_combat_thrusters ? f64(1.15) : 0)
		a.barrage = c
		a.barrageAt = t
		a.fired = 0
	} else if s == PRIMARY {
		a.hoverUntil = t + f64(0.6)
		beginChannel(w, a, a.hoverUntil, -1)
		a.hoverSpeed = f64(0.6)
		a.previousGap = gap(w, a, b)
		a.howCharge = c
		a.howStart = t
	} else if roll(w) {
		x = b.x
		y = b.y
		if s == SECONDARY {
			a.landMine = c
			a.landArrival = t + gap(w, a, b) / 2400
			a.landAt = max(t + f64(0.17), a.landArrival)
			a.landX = x
			a.landY = y
		} else {
			a.mineTouched = 0
			if living(w, b, t) {
				howExplosion(w, a, b, t, c)
			}
			a.cluster = c
			a.clusterEnd = t + 7
			for i = 0; i < 10; i += 1 {
				a.mineUsed[int(i)] = 0
			}
			a.mineX[0] = x + 320
			a.mineY[0] = y + 0
			a.mineX[1] = x + f64(258.8854381999832)
			a.mineY[1] = y + f64(188.09128073359142)
			a.mineX[2] = x + f64(98.88543819998318)
			a.mineY[2] = y + f64(304.3380852144491)
			a.mineX[3] = x + -f64(98.88543819998316)
			a.mineY[3] = y + f64(304.33808521444917)
			a.mineX[4] = x + -f64(258.8854381999831)
			a.mineY[4] = y + f64(188.09128073359145)
			a.mineX[5] = x + -320
			a.mineY[5] = y + f64(3.9188697572715304e-14)
			a.mineX[6] = x + -f64(258.8854381999832)
			a.mineY[6] = y + -f64(188.09128073359136)
			a.mineX[7] = x + -f64(98.88543819998321)
			a.mineY[7] = y + -f64(304.3380852144491)
			a.mineX[8] = x + f64(98.88543819998311)
			a.mineY[8] = y + -f64(304.33808521444917)
			a.mineX[9] = x + f64(258.8854381999831)
			a.mineY[9] = y + -f64(188.09128073359147)
		}
	}
	return true
}

howitzerUpkeep :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	c, d, distance, hits, i, present: f64
	if (a.barrage != 0 || a.howCharge != 0) && (a.hp == 0 || a.stasis != 0 || a.ccUntil > t ||
		a.silenceUntil > t) {
		a.hoverUntil = t
		a.barrage = 0
		a.howCharge = a.barrage
	}
	if a.howCharge != 0 {
		distance = gap(w, a, b)
		if t < a.howStart + f64(0.6) && distance + (distance - a.previousGap) <= 2000 {
			a.previousGap = distance
		} else {
			c = a.howCharge
			a.channel = 0
			a.howCharge = a.channel
			a.hoverUntil = t
			a.channelUntil = a.hoverUntil
			if living(w, b, t) && distance <= 2000 && roll(w) {
				a.rocketX = b.x
				a.rocketY = b.y
				a.rocketPortion = f64(0.65) + f64(0.35) * min(1, (t - a.howStart) / f64(0.6))
				a.rocketAt = t + distance / 4000
				a.rocket = c
			}
		}
	}
	if a.rocket != 0 && t >= a.rocketAt {
		c = a.rocket
		a.rocket = 0
		if living(w, b, t) && dist(w, b.x, b.y, a.rocketX, a.rocketY) <= 320 {
			howDamage(w, a, b, t, c, a.rocketPortion)
		}
	}
	if a.barrage != 0 {
		c = a.barrage
		for a.fired < 4 && t >= a.barrageAt + a.fired + 1 {
			a.fired += 1
			if living(w, b, t) {
				hits = 0
				for i = 0; i < 8; i += 1 {
					if roll(w) {
						hits += 1
					}
				}
				if hits != 0 {
					howDamage(w, a, b, t, c, hits / 32)
				}
			}
		}
		if a.fired == 4 {
			a.barrage = 0
		}
	}
	if a.landMine != 0 && t >= a.landAt {
		present = (living(w, b, t) && dist(w, b.x, b.y, a.landX, a.landY) <= 380 ? 1.0 : 0.0)
		if present != 0 || t >= a.landArrival + f64(2.5) {
			c = a.landMine
			a.landMine = 0
			if present != 0 && !(blocked(w, a, b, t, c)) {
				if applySkill(w, a, b, t, SECONDARY) {
					immobilize(w, a, b, t)
				}
				howDamage(w, a, b, t, c)
				if b.hp != 0 && displaceable(w, b, t) {
					d = a.aug == id_blast_off ? -715 : -550
					if dist(w, b.x, b.y, a.landX, a.landY) != 0 {
						displaceXY(w, b, a.landX, a.landY, d)
					} else {
						displace(w, b, a, d)
					}
				}
			}
		}
	}
	if a.cluster != 0 {
		if t >= a.clusterEnd {
			a.cluster = 0
		} else {
			for i = 0; i < 10; i += 1 {
				if a.mineUsed[int(i)] == 0 && living(w, b, t) &&
					dist(w, b.x, b.y, a.mineX[int(i)], a.mineY[int(i)]) <= 90 {
					howExplosion(w, a, b, t, a.cluster)
					a.mineUsed[int(i)] = 1
				}
			}
		}
	}
}
