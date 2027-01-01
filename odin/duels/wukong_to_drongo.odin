package duels

wukong :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64, slot: f64) -> bool {
	d, f: f64
	if slot == ULTIMATE {
		return true
	}
	if s >= 4 {
		if slot == PRIMARY {
			speed(w, a, t, spellAmount(w, a, b, s) / 100, 4)
		} else if slot == SECONDARY {
			a.cycleGuard = min(1, spellAmount(w, a, b, s, 1) / 100)
			a.cycleUntil = t + a.windup[int(s)]
			repeat(w, a, c, id_cycle, t, 1, a.windup[int(s)], 1)
		} else {
			d = gap(w, a, b)
			if d != 0 {
				f = min(850, d + 120) / d
				moveTo(w, a, a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f)
			}
			if roll(w) && strike(w, a, b, t, c) != 0 {
				slow(w, b, t, f64(0.4), f64(0.5))
			}
		}
	} else if slot == PRIMARY {
		haste(w, a, t, spellAmount(w, a, b, s), 4)
		if gap(w, a, b) > a.attackReach {
			travel(w, a, b, min(500, gap(w, a, b) - a.attackReach / 2))
		}
	} else if roll(w) {
		if slot == SECONDARY {
			if strike(w, a, b, t, c) != 0 {
				slow(w, b, t, f64(0.4), f64(0.75))
			}
		} else if !(blocked(w, a, b, t, c)) {
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c)
			if b.hp != 0 && displaceable(w, b, t) {
				slow(w, b, t, f64(0.3), f64(0.75))
				displace(w, b, a, -1000)
			}
		}
	}
	return true
}

bushTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, s: f64) {
	d, damage, n, seed: f64
	if !(inZone(w, a, b, t, j, 550)) {
		a.v1[int(j)] = 0
		return
	}
	if blocked(w, a, b, t, c) {
		return
	}
	seed = (s == ALTERNATE ? 1.0 : 0.0)
	n = seed != 0 ? f64(0.1) : f64(0.3) + f64(0.05) * a.rank[int(s)]
	if !(b.slowUntil > t && b.slow > n) {
		slow(w, b, t, n, seed != 0 ? 1 : STEP)
	}
	d = a.v1[int(j)] != 0 ? a.v2[int(j)] + dist(w, a.dx[int(j)], a.dy[int(j)], b.x, b.y) : 0
	a.v1[int(j)] = 1
	a.dx[int(j)] = b.x
	a.dy[int(j)] = b.y
	a.v2[int(j)] = d - floor(d / 35) * 35
	if d >= 35 {
		damage = seed != 0 ? spellValue(w, a, s, 1) : 1 + 3 * a.rank[int(s)]
		strike(w, a, b, t, c, 0, 0, floor(d / 35) * damage, TRUE_DAMAGE)
	}
}

bush :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64, x: f64, y: f64) {
	j: f64
	j = repeat(w, a, c, id_bush, t, s == ALTERNATE ? 32 : 64, STEP)
	eventPoint(w, a, j, x, y)
	bushTick(w, a, b, t, j, c, s)
}

adele :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	if s == PRIMARY {
		if areaHit(w, a, b, t, 550) {
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c)
			strike(w, a, b, t, c)
			strike(w, a, b, t, c, 1)
		}
	} else if s == ULTIMATE {
		if areaHit(w, a, b, t, 550) && !(blocked(w, a, b, t, c)) {
			if displaceable(w, b, t) {
				b.highJumpUntil = t
				b.hoverUntil = b.highJumpUntil
				b.airborne = b.hoverUntil
			}
			lock(w, a, b, t, c, s, 1)
			strike(w, a, b, t, c)
		}
		bush(w, a, b, t, c, s, a.x, a.y)
	} else if s == ALTERNATE {
		if roll(w) && areaHit(w, a, b, t, 1300) && !(blocked(w, a, b, t, c)) {
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c)
			if a.hp != 0 && a.rootUntil <= t && a.ground == 0 {
				travel(w, a, b, gap(w, a, b))
				if a.aug == id_seeds_of_dominion {
					refundSkill(w, a, s, t, f64(0.1))
					bush(w, a, b, t, c, s, b.x, b.y)
				}
			}
		}
	} else {
		a.vineUntil = t + f64(4.5)
		a.vineDefense = f64(0.175) + f64(0.025) * a.rank[SECONDARY]
		if areaHit(w, a, b, t, 800) {
			repeat(w, a, c, id_vine, t, 9, f64(0.5))
		}
	}
	return true
}

akeron :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	awake, n: f64
	updatePact(w, a, t)
	awake = (a.awakenedUntil > t ? 1.0 : 0.0)
	if s == PRIMARY {
		n = floor(spellValue(w, a, s, 1) * (awake != 0 ? f64(1.5) : 1)) + 1
		repeat(w, a, c, id_hellfire, t, n, f64(0.15))
	} else if s == SECONDARY && awake != 0 {
		if roll(w) {
			if b.hp != 0 && !(blocked(w, a, b, t, c)) {
				control(w, a, b, t, id_root, f64(1.5))
			}
			strike(w, a, b, t, c)
		}
	} else if s == ALTERNATE {
		if roll(w) && living(w, b, t) && strike(w, a, b, t, c, 0, gap(w, a, b) < 300 ? f64(1.35) : 1) != 0 {
			if awake != 0 {
				b.mawShred = f64(0.125) + f64(0.025) * a.rank[int(s)]
				b.mawUntil = t + 5
			}
			heal(w, a, spellAmount(w, a, a, s, 1) * (b.hp != 0 ? 1 : 3), t, 1)
		}
	} else if s == ULTIMATE {
		slow(w, a, t, f64(0.35), 3)
		repeat(w, a, c, id_consume, t, 12, f64(0.25), 1)
	} else {
		return false
	}
	return true
}

stopShredder :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	a.channel = 0
	a.shredder = a.channel
	a.channelUntil = t
	a.cd[ALTERNATE] = t + a.cooldown[ALTERNATE]
}

argus :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j: f64
	if s == PRIMARY {
		if roll(w) && living(w, b, t) {
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c)
		}
	} else if s == SECONDARY {
		if roll(w) {
			j = repeat(w, a, c, id_storm, t, 4, f64(0.5))
			eventPoint(w, a, j, b.x, b.y)
		}
	} else if s == ALTERNATE {
		a.obliteratorUntil = 0
		beginChannel(w, a, infinity(), -1)
		a.shredder = c
		repeat(w, a, c, id_shredder, t, infinity(), STEP)
	} else {
		repeat(w, a, c, id_beam, t, 2 + a.rank[int(s)], f64(0.65), 1)
		a.obliteratorUntil = a.channelUntil
	}
	return true
}

brutes :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	aimed, apex, i, j, r: f64
	r = a.rank[int(s)]
	if s == ULTIMATE {
		aimed = (roll(w) ? 1.0 : 0.0)
		unstoppable(w, a, t + f64(0.375))
		j = repeat(w, a, c, id_grab, t, 1, f64(0.25))
		eventPoint(w, a, j, a.x, a.y)
		a.dx[int(j)] = faceX(w, a, b)
		a.dy[int(j)] = faceY(w, a, b)
		a.v1[int(j)] = aimed
	} else if a.hero == id_bayle {
		if s == PRIMARY {
			repeat(w, a, c, id_slash, t, 3, f64(0.35), 1)
		} else if s == SECONDARY {
			a.howlUntil = t + 5
			a.howlLoss = 0
			a.howlRatio = f64(0.05) + f64(0.05) * r
			a.howlPower = spellValue(w, a, s, 1)
			a.howlVamp = 6 + 2 * r
			if areaHit(w, a, b, t, 550) && strike(w, a, b, t, c) != 0 {
				slow(w, b, t, f64(0.4), f64(1.5))
			}
		} else {
			return false
		}
	} else if s == PRIMARY {
		a.scentUntil = t + 8
		speed(w, a, t, spellValue(w, a, s) / 100, 8)
	} else if s == ALTERNATE {
		travel(w, a, b, 900)
		for i = 0; i < 2; i += 1 {
			apex = (a.aug == id_apex_hunter && a.cond_augment_boris_apex_hunter_active == 0 && b.hp < b.maxHp * f64(0.2) ? 1.0 : 0.0)
			if roll(w) && strike(w, a, b, t, c, 0, apex != 0 ? f64(1.7) : 1) != 0 {
				onHit(w, a, b, t, c)
			}
		}
	} else {
		a.barrierUntil = t + f64(2.5)
		a.barrierDefense = f64(0.17) + f64(0.03) * r
		repeat(w, a, c, id_bearicade, t, 1, f64(2.5))
	}
	return true
}

countess :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	d, enhanced, healing, isolated, j, other, x, y: f64
	if s == SECONDARY {
		line(w, a, b, t, c, 1200, 2500, f64(125) / 2)
	} else if s == ULTIMATE {
		if living(w, b, t) && !(blocked(w, a, b, t, c)) {
			other = b.ccUntil
			enhanced = (a.hemorrhage > t ? 1.0 : 0.0)
			travel(w, a, b, gap(w, a, b))
			lock(w, a, b, t, c, s)
			if b.ccUntil > other {
				b.holdOther = other
				b.feastHold = t + f64(0.75)
			}
			j = repeat(w, a, c, id_feast, t, 1, f64(0.75), 1)
			a.v1[int(j)] = enhanced
		}
	} else if s == PRIMARY {
		x = a.x
		y = a.y
		d = gap(w, a, b)
		travel(w, a, b, d <= 350 || roll(w) ? d : max(0, d - 350 - 1))
		if areaHit(w, a, b, t, 350) && strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.35), f64(1.5))
		}
		j = repeat(w, a, c, id_slip, t, 27, STEP)
		eventPoint(w, a, j, x, y)
	} else if areaHit(w, a, b, t, 550) {
		isolated = (a.aug == id_sanguine_slash && a.cond_augment_countess_sanguine_slash_active == 0 ? 1.0 : 0.0)
		healing = f64(5.5) * spellAmount(w, a, a, s, 1) * (isolated != 0 ? f64(1.5) : 1)
		if strike(w, a, b, t, c, 0, isolated != 0 ? f64(1.2) : 1) != 0 {
			heal(w, a, healing, t, 1)
		}
	}
	return true
}

crunch :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	enhanced, j, ref, skill, uppercut: f64
	skill = s == ULTIMATE ? a.lastCombo - 1 : s
	if s != ULTIMATE {
		a.lastCombo = s + 1
	}
	enhanced = (a.turbo == 2 && a.turboUntil > t ? 1.0 : 0.0)
	a.turbo = enhanced != 0 ? 0 : (a.turboUntil > t ? a.turbo : 0) + 1
	a.turboUntil = t + 10
	a.punch = 1
	if skill == ALTERNATE {
		a.rushUntil = t + f64(0.25)
		j = schedule(w, a, c, id_crunch, t + f64(0.25), 1, 0, t + f64(0.25), ALTERNATE)
		a.v1[int(j)] = enhanced
		return true
	}
	uppercut = (enhanced != 0 && skill == SECONDARY ? 1.0 : 0.0)
	if (uppercut != 0 ? (areaHit(w, a, b, t, 550) ? 1.0 : 0.0) : (roll(w) ? 1.0 : 0.0)) == 0 ||
		blocked(w, a, b, t, c) {
		return true
	}
	if skill == SECONDARY {
		slow(w, b, t, f64(0.5), 1)
		if enhanced != 0 {
			control(w, a, b, t, id_stun, 1)
		}
	}
	falcon := uppercut != 0 && a.aug == id_falcon_crunch
	if falcon && a.airborne > t && a.cd[SECONDARY] > t {
		a.cd[SECONDARY] += (a.cd[SECONDARY] - t) * f64(0.25)
	}
	ref = enhanced != 0 && skill == PRIMARY ? a.field_Empowered : row(w, a, skill)
	strike(w, a, b, t, c, 0, falcon ? f64(1.2) : 1, 0, 0, 0, ref)
	return true
}

boomerang :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64) {
	if living(w, b, t) && roll(w) && strike(w, a, b, t, c) != 0 {
		slow(w, b, t, f64(0.325) + f64(0.025) * a.rank[ALTERNATE], f64(1.5))
	}
}

drongo :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	aimed, dx, dy, j, movable, x, y: f64
	if s == SECONDARY {
		a.radsUntil = t + 4
		haste(w, a, t, f64(17.5) + f64(2.5) * a.rank[int(s)], 4)
	} else if s == PRIMARY {
		x = b.x
		y = b.y
		if roll(w) && living(w, b, t) {
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c)
		}
		j = repeat(w, a, c, id_gas, t, 10, f64(0.3))
		eventPoint(w, a, j, x, y)
	} else if s == ALTERNATE {
		boomerang(w, a, b, t, c)
		repeat(w, a, c, id_return, t, 1, f64(0.6))
	} else {
		dx = faceX(w, a, b)
		dy = faceY(w, a, b)
		aimed = (roll(w) ? 1.0 : 0.0)
		a.immuneUntil = max(a.immuneUntil, t + STEP)
		if aimed != 0 && areaHit(w, a, b, t, 1550) && !(blocked(w, a, b, t, c)) {
			movable = (displaceable(w, b, t) ? 1.0 : 0.0)
			strike(w, a, b, t, c)
			if movable != 0 && b.hp != 0 {
				interrupt(w, b, a, t)
				displace(w, b, a, -300)
				immobilize(w, a, b, t)
			}
		}
		moveTo(w, a, a.x - 800 * dx, a.y - 800 * dy)
	}
	return true
}

firstEvent :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, s: f64, i: f64, tag: f64) -> bool {
	boris, d, damage, dur, dx, dy, echo, execute, k, lost, r, recovery, target, thresholdValue, x, y: f64
	r = a.rank[int(f64(i64(s) % i64(4)))]
	if tag == id_cycle {
		if a.ccUntil <= t && a.silenceUntil <= t && a.stasis == 0 && areaHit(w, a, b, t, 1200) && roll(w) &&
			!(shieldBlocks(w, a, b, t, EFFECT)) {
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c)
		}
	} else if tag == id_bush {
		bushTick(w, a, b, t, j, c, s)
	} else if tag == id_vine {
		if !(areaHit(w, a, b, t, 1000)) {
			return false
		}
		strike(w, a, b, t, c)
	} else if tag == id_hellfire {
		if !(living(w, b, t)) {
			return false
		}
		if (i == a.count[int(j)] || roll(w)) &&
			strike(w, a, b, t, c, 0, max(f64(0.2), 1 - f64(0.2) * a.v1[int(j)])) != 0 {
			a.v1[int(j)] += 1
			slow(w, b, t, f64(0.07) * min(5, a.v1[int(j)]), 1)
		}
	} else if tag == id_consume {
		if areaHit(w, a, b, t, 550) {
			if a.aug == id_roar_of_torment {
				if strike(w, a, b, t, c, 0, f64(3.75)) != 0 && displaceable(w, b, t) {
					displace(w, b, a, -90)
				}
			} else if a.v1[int(j)] == 0 && strike(w, a, b, t, c) != 0 && b.hp != 0 {
				if displaceable(w, b, t) {
					displace(w, b, a, 90)
				}
				if gap(w, a, b) <= 120 {
					a.v1[int(j)] = 1
					damage = strike(w, a, b, t, c, 1)
					recovery = (a.maxHp - a.hp) * (f64(0.015) + f64(0.01) * r) + (f64(0.3) + f64(0.1) * r) * damage
					thresholdValue = (10 + f64(0.03) * bonusPower(w, a) + f64(0.02) * magic(w, a)) / 100
					execute = (b.hp > 0 && b.hp < b.maxHp * thresholdValue ? 1.0 : 0.0)
					if execute != 0 {
						strike(w, a, b, t, c, 1, 0, b.hp, TRUE_DAMAGE)
					}
					if execute != 0 && b.hp == 0 {
						awaken(w, a, t)
						a.maxHp += 75 + 25 * r
						heal(w, a, f64(2.5) * recovery, t, 1)
					} else {
						heal(w, a, recovery, t, 1)
					}
				}
			}
		}
	} else if tag == id_storm {
		if inZone(w, a, b, t, j, 400) {
			if strike(w, a, b, t, c) != 0 {
				slow(w, b, t, f64(0.2) + f64(0.05) * r, 1)
			}
			if i == 4 && b.hp != 0 && displaceable(w, b, t) && !(blocked(w, a, b, t, c)) {
				b.x = a.ex[int(j)]
				b.y = a.ey[int(j)]
			}
		}
	} else if tag == id_shredder {
		if a.shredder != c {
			return false
		}
		if !(areaHit(w, a, b, t, 1550)) || f64(i64(i) % i64(2)) == 0 && i > 2 && a.mana < a.cost[ALTERNATE] {
			stopShredder(w, a, t)
			return false
		}
		if f64(i64(i) % i64(2)) == 0 {
			if i > 2 {
				a.mana -= a.cost[ALTERNATE]
			}
			if !(shieldBlocks(w, a, b, t, EFFECT)) {
				strike(w, a, b, t, c)
			}
			if b.hp == 0 {
				stopShredder(w, a, t)
				return false
			}
		}
	} else if tag == id_beam {
		if !living(w, b, t) || (a.aug != id_infinite_obliteration && gap(w, a, b) > 5000) {
			a.channelUntil = t
			return false
		}
		if roll(w) && strike(w, a, b, t, c, 0, 1 + f64(1.5) * (1 - fraction(w, b))) != 0 {
			slow(w, b, t, f64(0.6), a.aug == id_infinite_obliteration ? f64(1.5) : 1)
		}
	} else if tag == id_grab {
		boris = (a.hero == id_boris ? 1.0 : 0.0)
		d = boris != 0 ? 1500 : 900
		x = a.ex[int(j)]
		y = a.ey[int(j)]
		dx = a.dx[int(j)]
		dy = a.dy[int(j)]
		target = (a.v1[int(j)] != 0 && living(w, b, t) && path(w, x, y, dx, dy, b, 0, d, 150) ? 1.0 : 0.0)
		if target != 0 {
			d = (b.x - x) * dx + (b.y - y) * dy
		}
		moveTo(w, a, x + dx * d, y + dy * d)
		if target != 0 && !(blocked(w, a, b, t, c)) {
			dur = boris != 0 ? f64(0.625) : 1
			unstoppable(w, a, t + dur)
			if displaceable(w, b, t) {
				control(w, a, b, t, id_suspend, dur)
			}
			if boris != 0 {
				k = schedule(w, a, c, id_slam, t + dur)
				a.v1[int(k)] = max(0, b.maxHp - b.baseHealth) * (f64(0.15) + f64(0.15) * r)
			} else {
				k = schedule(w, a, c, id_king, t + STEP, 8, STEP)
			}
			eventPoint(w, a, k, a.x, a.y)
		}
	} else if tag == id_slam {
		if inZone(w, a, b, t, j, 350) && strike(w, a, b, t, c, 0, 1, a.v1[int(j)]) != 0 {
			slow(w, b, t, f64(0.75), f64(1.25))
		}
	} else if tag == id_king {
		strike(w, a, b, t, c)
		if i == 8 && inZone(w, a, b, t, j, 350) {
			strike(w, a, b, t, c, 1)
		}
	} else if tag == id_slash {
		if roll(w) && strike(w, a, b, t, c) != 0 {
			a.v1[int(j)] += 1
			if i == 3 {
				control(w, a, b, t, id_stun, 1)
			}
			if a.v1[int(j)] == 3 {
				burn(w, b, id_bayle, 6 * spellAmount(w, a, b, s, 1), t, 3, PHYSICAL)
			}
		}
	} else if tag == id_bearicade {
		if areaHit(w, a, b, t, 550) {
			if !(blocked(w, a, b, t, c)) {
				control(w, a, b, t, id_fear, f64(1.4))
			}
			strike(w, a, b, t, c)
		}
	} else if tag == id_feast {
		b.feastHold = 0
		lost = strike(w, a, b, t, c, 0, a.v1[int(j)] != 0 ? f64(1.5) : 1)
		if lost != 0 && a.v1[int(j)] != 0 {
			heal(w, a, lost, t, 1)
		}
	} else if tag == id_slip {
		if a.hp <= a.maxHp * f64(0.35) && living(w, a, t) && a.castReady <= t && a.channelUntil <= t &&
			a.ccUntil <= t && a.silenceUntil <= t && a.rootUntil <= t && a.airborne <= t && a.ground == 0 &&
			living(w, b, t) {
			x = a.ex[int(j)]
			y = a.ey[int(j)]
			if dist(w, x, y, b.x, b.y) > gap(w, a, b) {
				echo = (a.aug == id_shadow_echo && gap(w, a, b) <= 350 ? 1.0 : 0.0)
				travelXY(w, a, x, y, dist(w, a.x, a.y, x, y))
				a.shadowRetreat = t + f64(1.5)
				if echo != 0 {
					strike(w, a, b, t, c)
				}
				return false
			}
		}
	} else if tag == id_crunch {
		if roll(w) && living(w, b, t) && !(blocked(w, a, b, t, c)) {
			travel(w, a, b, 900 * (a.aug == id_lunge_crunch ? f64(1.15) : 1))
			lock(w, a, b, t, c, ALTERNATE)
			if a.v1[int(j)] != 0 && displaceable(w, b, t) {
				displace(w, b, a, -300)
			}
			strike(w, a, b, t, c, 0, 1, 0, 0, 0, row(w, a, ALTERNATE))
		}
	} else if tag == id_gas {
		if a.field_Full_cloud_healing != 0 && a.hp != 0 &&
			dist(w, a.x, a.y, a.ex[int(j)], a.ey[int(j)]) <= 350 {
			heal(w, a, amount(w, a, a, a.field_Full_cloud_healing) / 10, t, 1)
		}
		if inZone(w, a, b, t, j, 350) && !(blocked(w, a, b, t, c)) {
			burn(w, b, id_drongo, amount(w, a, b, a.passive), t, 3, PHYSICAL)
		}
	} else if tag == id_return {
		boomerang(w, a, b, t, c)
	} else {
		w.fault = id_first_event
	}
	return true
}
