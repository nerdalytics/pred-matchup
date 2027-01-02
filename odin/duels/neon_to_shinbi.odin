package duels

neon :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	boosted, j: f64
	boosted = (a.threads == 3 || a.overclock > t ? 1.0 : 0.0)
	if s == ULTIMATE {
		speed(w, a, t, f64(0.1) + f64(0.05) * a.rank[int(s)], 8)
		a.overclock = t + 8
		repeat(w, a, c, id_overclock, t, 56, STEP, 0, 1)
		return true
	}
	a.threads = boosted != 0 ? 0 : a.threads + 1
	if s == PRIMARY {
		if roll(w) {
			strike(w, a, b, t, c)
		}
		repeat(w, a, c, id_thread, t, boosted != 0 ? 2 : 1, f64(0.375))
	} else if s == ALTERNATE {
		travel(w, a, b, 450)
		a.followUp = t + 3
		if a.aug == id_ghost_in_the_machine {
			a.hidden = t + 1
		}
	} else if roll(w) {
		j = repeat(w, a, c, id_neon, t, 1, f64(0.5))
		eventPoint(w, a, j, b.x, b.y)
		a.v1[int(j)] = boosted
	}
	return true
}

undoMax :: proc "contextless" (w: ^World, a: ^Actor, t: f64, n: f64) {
	i: f64
	i = a.maxChanges
	if !has_room(w, i, len(a.changeAt)) { return }
	a.changeAt[int(i)] = t
	a.changeValue[int(i)] = n
	a.maxChanges += 1
}

rampage :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	bonus, n, power, x, y: f64
	if s == PRIMARY {
		if areaHit(w, a, b, t, 4000) && roll(w) && !(shieldBlocks(w, a, b, t, EFFECT)) {
			bonus = a.aug == id_rock_awe ? min(1, gap(w, a, b) / 4000) : 0
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c, 0, 1 + bonus)
		}
	} else if s == ALTERNATE {
		x = a.x
		y = a.y
		travel(w, a, b, pounceReach(w, a, t))
		if roll(w) && areaHit(w, a, b, t, enraged(w, a, t) ? 375 : 320) {
			if strike(w, a, b, t, c) != 0 && b.hp != 0 && displaceable(w, b, t) {
				if gap(w, a, b) != 0 {
					displace(w, b, a, -150)
				} else {
					displaceXY(w, b, x, y, -150)
				}
			}
		}
	} else if s == SECONDARY {
		if a.behemothUntil > t && a.cond_behemoth == 0 {
			refundSkill(w, a, SECONDARY, t, f64(0.35))
		}
		if a.aug == id_the_rumbling {
			slow(w, a, t, f64(0.6), f64(0.8))
		}
		repeat(w, a, c, id_rumble, t, 2, f64(0.25))
	} else {
		a.behemothUntil = t + 10
		if a.aug == id_tiny_titan {
			a.tinyTitanUntil = t + 10
			a.tinyTitanSpeed = amount(w, a, a, a.field_Total_attack_speed_bonus____) / 100
		}
		if a.cond_behemoth == 0 {
			n = amount(w, a, a, a.field_Temporary_maximum_health)
			power = amount(w, a, a, a.field_Power_from_health)
			a.maxHp += n
			a.hp += n
			if a.rumblePower != 0 {
				a.heroPower += amount(w, a, a, a.field_Power_from_health) - power
			}
			undoMax(w, a, t + 10, -n)
		}
		speed(w, a, t, amount(w, a, a, a.field_Movement_speed____) / 100, 10)
		repeat(w, a, c, id_behemoth, t, 10, 1)
	}
	return true
}

renna :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j, n: f64
	if s == PRIMARY {
		j = repeat(w, a, c, id_soul_orb, t, 8, f64(0.5))
		eventPoint(w, a, j, b.x, b.y)
		a.v1[int(j)] = (a.aug == id_communion ? 600 : 500) * (1 + floor(a.cond_essence / 10) / 100)
	} else if s == ALTERNATE {
		if a.aug == id_netherward {
			protect(w, a, amount(w, a, a, a.field_Soulfire_shield), t + 2, t)
		}
		n = 3 + floor(a.cond_essence / 50)
		repeat(w, a, c, id_netherward, t, n, f64(1.5) / n)
	} else if s == SECONDARY {
		repeat(w, a, c, id_essence, t, 1, f64(1.5), 1)
	} else {
		j = repeat(w, a, c, id_renna, t, 1, f64(1.5), 1)
		eventPoint(w, a, j, b.x, b.y)
	}
	return true
}

revenant :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j, share: f64
	if s == SECONDARY {
		if roll(w) && strike(w, a, b, t, c) != 0 {
			a.scarUntil = t + 6
			a.scar = 4
		}
	} else if s == PRIMARY {
		j = repeat(w, a, c, id_obliterate, t, 10, f64(0.1), 1)
		a.v1[int(j)] = (a.scarUntil > t && a.scar != 0 ? 1.0 : 0.0)
	} else if s == ULTIMATE {
		if living(w, b, t) && !(blocked(w, a, b, t, c)) {
			share = f64(0.05) + f64(0.01) * a.rank[int(s)]
			transfer(w, a, b, t, share * b.ad, share * b.ap, 4 + a.rank[int(s)])
			slow(w, b, t, f64(0.8), f64(0.7))
		}
	} else {
		return false
	}
	return true
}

riktor :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	cc, chained, halt, j: f64
	if s == ALTERNATE {
		a.riplashUntil = t + f64(1925) / 3500
		line(w, a, b, t, c, 1925, 3500, 65, id_riplash, 1)
	} else if s == SECONDARY {
		a.fieldUntil = t + f64(4.5)
		protect(w, a, spellValue(w, a, s), a.fieldUntil, t)
		speed(w, a, t, f64(0.07) + f64(0.01) * a.rank[int(s)], f64(4.5))
		repeat(w, a, c, id_riktor, t, 9, f64(0.5))
	} else {
		chained = (roll(w) && areaHit(w, a, b, t, 550) && !(elevated(w, b, t)) && !(blocked(w, a, b, t, c)) ? 1.0 : 0.0)
		if chained != 0 {
			if s == ULTIMATE {
				cc = b.ccUntil
				halt = b.haltedUntil
			} else {
				b.shields = 0
				b.reprisal = b.shields
			}
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c)
		}
		if s == ULTIMATE {
			j = repeat(w, a, c, id_skewer, t, 1, a.duration[int(s)], 1)
			a.v1[int(j)] = chained
			a.v2[int(j)] = cc
			a.v3[int(j)] = halt
			a.v4[int(j)] = t + a.duration[int(s)]
		}
	}
	return true
}

projectileContact :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, tag: f64) {
	movable: f64
	if tag == 0 {
		strike(w, a, b, t, c)
	} else if tag == id_riplash {
		a.riplashUntil = t
		if blocked(w, a, b, t, c) {
			return
		}
		movable = (displaceable(w, b, t) ? 1.0 : 0.0)
		strike(w, a, b, t, c)
		if movable != 0 && b.hp != 0 {
			interrupt(w, b, a, t)
			b.highJumpUntil = t
			b.hoverUntil = b.highJumpUntil
			b.airborne = b.hoverUntil
			displace(w, b, a, gap(w, a, b))
			immobilize(w, a, b, t)
		}
	} else {
		supportContact(w, a, b, t, c, tag)
	}
}

scarlett :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	if s == PRIMARY {
		repeat(w, a, c, id_cindara, t, 1, f64(0.25), 1)
	} else if s == ALTERNATE {
		repeat(w, a, c, id_scarlett, t, 3, f64(0.25))
	} else if s == ULTIMATE {
		if roll(w) && areaHit(w, a, b, t, 960) && !(blocked(w, a, b, t, c)) {
			lock(w, a, b, t, c, s)
			a.airborne = t + a.duration[int(s)]
			a.immuneUntil = max(a.immuneUntil, a.airborne)
			repeat(w, a, c, id_swan, t, 1, a.duration[int(s)])
			if a.aug == id_coup_de_grace {
				repeat(w, a, c, id_coup, t, (6 + 2 * a.rank[int(s)]) * 8, STEP)
			}
		}
	} else {
		return false
	}
	return true
}

finishFury :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	moveTo(w, a, b.x, b.y)
	a.stoneUntil = t
	a.hidden = a.stoneUntil
	if a.immuneUntil == a.furyEnd {
		a.immuneUntil = max(t, a.furyImmune)
	}
	a.fury = 0
}

heresy :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64) {
	a.wingsUntil = t + 7
	a.hasteUntil = a.wingsUntil
	a.haste = 20 * a.rank[ULTIMATE]
	speed(w, a, t, f64(0.15) + f64(0.05) * a.rank[ULTIMATE], 7)
	if areaHit(w, a, b, t, 550) && strike(w, a, b, t, c) != 0 {
		burn(w, b, id_wings, amount(w, a, b, a.field_Burn), t, 2, TRUE_DAMAGE)
	}
}

serath :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j: f64
	if s == PRIMARY {
		a.furyEnd = t + 1
		a.furyImmune = a.immuneUntil
		a.stoneUntil = a.furyEnd
		a.hidden = a.stoneUntil
		a.immuneUntil = max(a.immuneUntil, a.furyEnd)
		a.fury = c
		repeat(w, a, c, id_fury, t, 5, f64(0.2))
	} else if s == SECONDARY {
		a.airborne = t + f64(0.375)
		j = repeat(w, a, c, id_ascend, t, 1, f64(0.375))
		eventPoint(w, a, j, a.x, a.y)
		chase(w, a, b, j, 1350)
		a.v1[int(j)] = (roll(w) ? 1.0 : 0.0)
		a.v2[int(j)] = a.airborne
	} else if s == ALTERNATE {
		a.next = t
		if roll(w) && areaHit(w, a, b, t, 550) && strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.45), f64(1.5))
			onHit(w, a, b, t, c)
		}
	} else {
		heresy(w, a, b, t, c)
	}
	return true
}

sevarog :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	d, dx, dy, gain, j, n, pursuit, tier, x, y: f64
	tier = min(4, floor(souls(w, a) / 40))
	dx = faceX(w, a, b)
	dy = faceY(w, a, b)
	pursuit = (a.aug == id_unholy_pursuit ? 1.0 : 0.0)
	if s == ALTERNATE {
		x = a.x
		y = a.y
		moveTo(w, a, x + 900 * dx, y + 900 * dy)
		if roll(w) && living(w, b, t) && path(w, x, y, dx, dy, b, 0, 900, 150) {
			lock(w, a, b, t, c, s)
			if strike(w, a, b, t, c) != 0 && pursuit != 0 {
				gainSoul(w, a)
			}
		}
	} else if s == ULTIMATE {
		if roll(w) && areaHit(w, a, b, t, 425) && !(blocked(w, a, b, t, c)) {
			d = 425 * (a.aug == id_gravebreaker ? f64(1.15) + f64(0.35) * tier : 1)
			if pursuit != 0 {
				a.cd[ALTERNATE] = t
			}
			strike(w, a, b, t, c)
			if b.hp != 0 && displaceable(w, b, t) {
				b.x += dx * d
				b.y += dy * d
			}
		}
	} else if s == PRIMARY {
		if roll(w) && areaHit(w, a, b, t, 550) && strike(w, a, b, t, c) != 0 && b.hp != 0 {
			if a.aug == id_grim_harvest && b.hp < b.maxHp * f64(0.06) {
				hit(w, a, b, b.hp, TRUE_DAMAGE, t)
				if b.hp == 0 {
					if b.takedownAt == t {
						gainSoul(w, a)
					}
					return true
				}
			}
			n = b.maxHp * (f64(0.016) + f64(0.002) * a.rank[int(s)])
			b.maxHp -= n
			b.hp = min(b.hp, b.maxHp)
			gain = tier >= 3 ? 2 * n : n
			a.maxHp += gain
			a.hp += gain
			undoMax(w, a, t + 15, -gain)
			undoMax(w, b, t + 15, n)
		}
	} else if roll(w) && living(w, b, t) {
		x = b.x
		y = b.y
		if strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.3), 2)
			j = repeat(w, a, c, id_subjugate, t, 16, STEP)
			eventPoint(w, a, j, x, y)
		}
	}
	return true
}

shinbi :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	if s == PRIMARY {
		line(w, a, b, t, c, 1650, 3800, 95)
	} else if s == SECONDARY {
		speed(w, a, t, f64(0.2), f64(2.4))
		protect(w, a, spellValue(w, a, s, 1), t + f64(2.4), t)
		repeat(w, a, c, id_shinbi, t, 3, f64(0.8))
	} else if s == ALTERNATE {
		spendCharge(w, a, t, ALTERNATE, f64(0.75))
		travel(w, a, b, 900)
		if roll(w) {
			strike(w, a, b, t, c)
		}
	} else {
		if a.trackedUntil > t && b.hp != 0 {
			repeat(w, a, c, id_wolves, t, 8, f64(0.25))
		}
		a.trackedUntil = 0
		a.track = a.trackedUntil
	}
	return true
}

comboMore :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, s: f64, i: f64, tag: f64) -> bool {
	damage, k, lost, outer, r: f64
	r = a.rank[int(s)]
	if tag == id_overclock {
		if b.hp == 0 {
			return false
		}
		if living(w, a, t) && a.ccUntil <= t && a.silenceUntil <= t && a.rootUntil <= t && a.airborne <= t &&
			a.ground == 0 && living(w, b, t) {
			if roll(w) {
				strike(w, a, b, t, c, 0, 1 + f64(0.9) * (1 - fraction(w, b)))
			}
			return false
		}
	} else if tag == id_thread {
		if roll(w) {
			strike(w, a, b, t, c, 0, 1, 0, TRUE_DAMAGE)
		}
	} else if tag == id_neon {
		if inZone(w, a, b, t, j, 475) && strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.35), f64(0.9) + f64(0.1) * r)
			if a.v1[int(j)] != 0 {
				control(w, a, b, t, id_stun, f64(0.9) + f64(0.1) * r)
			}
		}
	} else if tag == id_rumble {
		if areaHit(w, a, b, t, 500) && !(blocked(w, a, b, t, c)) {
			slow(w, b, t, min(1, (40 + f64(0.004) * bonusHealth(w, a)) / 100), f64(1.5))
			if strike(w, a, b, t, c, 0, f64(0.5)) != 0 && a.aug == id_the_rumbling {
				a.cd[SECONDARY] = t
			}
		}
	} else if tag == id_behemoth {
		heal(w, a, a.maxHp * (f64(0.015) * r + f64(0.03) * (areaHit(w, a, b, t, 1000) ? 1.0 : 0.0)), t, 1)
	} else if tag == id_soul_orb {
		if inZone(w, a, b, t, j, a.v1[int(j)]) {
			lost = strike(w, a, b, t, c, 0, f64(1) / 8)
			if lost != 0 {
				if a.aug != id_communion && b.hp != 0 && fraction(w, b) < f64(0.06) + floor(a.cond_essence / 30) / 100 {
					hit(w, a, b, b.hp, TRUE_DAMAGE, t)
				}
				heal(w, a, lost * (f64(0.14) + f64(0.02) * r), t, 1)
			}
		}
	} else if tag == id_netherward {
		if roll(w) {
			strike(w, a, b, t, c)
		}
	} else if tag == id_essence {
		if roll(w) {
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c, 0, 1, floor(a.cond_essence / 30) / 100 * b.hp)
		}
	} else if tag == id_renna {
		moveTo(w, a, a.ex[int(j)], a.ey[int(j)])
		schedule(w, a, c, id_soul, t + f64(0.5), 10 + floor(a.cond_essence / 50), f64(0.5))
	} else if tag == id_soul {
		if areaHit(w, a, b, t, 900) {
			strike(w, a, b, t, c)
		}
	} else if tag == id_obliterate {
		if !(living(w, b, t)) {
			return false
		}
		if a.v1[int(j)] == 0 {
			rand(w)
		}
		if strike(w, a, b, t, c, 0, a.v2[int(j)] != 0 ? f64(0.1) : 1) != 0 {
			a.v2[int(j)] = 1
		}
	} else if tag == id_skewer {
		if a.v1[int(j)] != 0 && gap(w, a, b) <= 550 {
			strike(w, a, b, t, c)
		}
	} else if tag == id_riktor {
		if areaHit(w, a, b, t, 550) {
			strike(w, a, b, t, c, 1, f64(1) / 9)
		}
	} else if tag == id_cindara {
		if areaHit(w, a, b, t, 560) {
			outer = (gap(w, a, b) > 300 ? 1.0 : 0.0)
			if strike(w, a, b, t, c, 0, 1, outer != 0 ? amount(w, a, b, a.field_Outer_bonus) : 0) != 0 &&
				outer != 0 {
				a.cindaraUntil = t + 4
				slow(w, b, t, f64(0.375) + f64(0.025) * r, f64(1.5))
			}
		}
	} else if tag == id_scarlett {
		if roll(w) {
			criticalHit(w, a, b, t, c)
		}
	} else if tag == id_swan {
		if living(w, b, t) && a.stasis == 0 {
			moveTo(w, a, b.x, b.y)
			strike(w, a, b, t, c)
		}
	} else if tag == id_coup {
		if b.hp == 0 {
			k = schedule(w, a, c, id_zone, t + 1, 5, 1)
			eventPoint(w, a, k, b.x, b.y)
			return false
		}
	} else if tag == id_zone {
		if a.hp != 0 && dist(w, a.x, a.y, a.ex[int(j)], a.ey[int(j)]) <= 600 {
			heal(w, a, amount(w, a, a, a.field_Zone_healing_per_second), t, 1)
		}
	} else if tag == id_fury {
		if a.fury != c {
			return false
		}
		if b.hp == 0 {
			finishFury(w, a, b, t)
			return false
		}
		if living(w, b, t) {
			damage = strike(w, a, b, t, c, 0, a.v1[int(j)] != 0 ? f64(0.3) : 1)
			a.v1[int(j)] = 1
			if damage != 0 {
				onHit(w, a, b, t, c, f64(0.35))
			}
		}
		if i == 5 || b.hp == 0 {
			finishFury(w, a, b, t)
		}
	} else if tag == id_ascend {
		if a.stasis == 0 && a.airborne == a.v2[int(j)] {
			moveTo(w, a, a.ex[int(j)], a.ey[int(j)])
			if a.v1[int(j)] != 0 && areaHit(w, a, b, t, 450) && strike(w, a, b, t, c) != 0 {
				lock(w, a, b, t, c, s)
			}
		}
	} else if tag == id_subjugate {
		if dist(w, a.ex[int(j)], a.ey[int(j)], b.x, b.y) > 400 {
			if strike(w, a, b, t, c, 0, 0, 60 + 15 * r + f64(0.6) * a.ap) != 0 {
				control(w, a, b, t, id_stun, f64(1.4))
			}
			return false
		}
	} else if tag == id_shinbi {
		if areaHit(w, a, b, t, 500) {
			strike(w, a, b, t, c)
		}
		if i == 3 {
			protect(w, a, spellValue(w, a, s, 1), t + f64(2.4), t)
		}
	} else if tag == id_wolves {
		if strike(w, a, b, t, c) != 0 && b.hp == 0 && b.revivalAt == 0 && b.reviveAt == 0 &&
			a.aug == id_encore {
			a.cd[ULTIMATE] = t
		}
	} else {
		w.fault = id_combo_more
	}
	return true
}
