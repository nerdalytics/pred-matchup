package duels

weakenTome :: proc "contextless" (w: ^World, b: ^Actor, t: f64, r: f64, first: f64) {
	slow(w, b, t, f64(0.325) + f64(0.025) * r, first != 0 ? f64(1.5) : 1)
	b.tomeUntil = t + (first != 0 ? f64(1.75) : 1)
	b.tome = f64(0.05) + f64(0.01) * r
}

faith :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j, x, y: f64
	if s == SECONDARY {
		repeat(w, a, c, id_prayer, t, 7, f64(0.2), 1)
	} else if s == ULTIMATE {
		speed(w, a, t, f64(0.12) + f64(0.08) * a.rank[int(s)], f64(5.5))
		if areaHit(w, a, b, t, 550) {
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c)
		}
		heal(w, a, spellValue(w, a, s, 1), t, 1)
		repeat(w, a, c, id_church, t, 11, f64(0.5))
	} else if s == ALTERNATE {
		x = b.x
		y = b.y
		impact := roll(w)
		if impact && strike(w, a, b, t, c) != 0 {
			weakenTome(w, b, t, a.rank[int(s)], 1)
		}
		if !impact && a.aug == id_book_buddy {
			// A missed book can acquire its target for 15s at max rank,
			// then pursues for up to another 2.5s before it expands.
			j = repeat(w, a, c, id_seeking_book, t, 140, STEP)
			d := gap(w, a, b)
			if d == 0 {
				x -= 300
			} else {
				x += (a.x - x) / d * -300
				y += (a.y - y) / d * -300
			}
			eventPoint(w, a, j, x, y)
			a.v1[int(j)] = t + 15
			return true
		}
		j = repeat(w, a, c, id_book, t, 5, f64(0.5))
		eventPoint(w, a, j, x, y)
	} else {
		return false
	}
	return true
}

feng :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	d, exiting, i, reach: f64
	if s == PRIMARY {
		a.fengWard = t + f64(1.5)
	} else if s == ALTERNATE {
		d = gap(w, a, b)
		exiting = (a.sweepUntil > t && d <= 550 && !(canExecute(w, a, b)) ? 1.0 : 0.0)
		reach = exiting != 0 ? 900 : min(d, 900)
		if exiting != 0 {
			moveTo(w, a, a.x + reach * faceX(w, a, b), a.y + reach * faceY(w, a, b))
			a.dashExitUntil = t + f64(0.75)
		} else {
			travel(w, a, b, reach)
		}
		a.sweepUntil = 0
		if roll(w) && living(w, b, t) && (d <= reach || gap(w, a, b) <= 150) {
			strike(w, a, b, t, c)
		}
	} else if s == SECONDARY {
		for i = 0; i < 2; i += 1 {
			if areaHit(w, a, b, t, 550) && !(blocked(w, a, b, t, c)) &&
				strike(w, a, b, t, c, 0, 1, amount(w, a, b, a.field_Extra_when_isolated)) != 0 {
				slow(w, b, t, f64(0.4), f64(1.25))
				a.sweepUntil = t + f64(1.25)
			}
		}
	} else if roll(w) && areaHit(w, a, b, t, 550) && !(blocked(w, a, b, t, c)) {
		if canExecute(w, a, b) {
			a.shatter = 1
			strike(w, a, b, t, c, 0, 0, b.hp, TRUE_DAMAGE)
			a.shatter = 0
		} else {
			strike(w, a, b, t, c)
		}
	}
	return true
}

aimPoint :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, j: f64) {
	eventPoint(w, a, j, a.x, a.y)
	a.dx[int(j)] = faceX(w, a, b)
	a.dy[int(j)] = faceY(w, a, b)
}

along :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, j: f64) -> f64 {
	return (b.x - a.ex[int(j)]) * a.dx[int(j)] + (b.y - a.ey[int(j)]) * a.dy[int(j)]
}

across :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, j: f64) -> f64 {
	return abs((b.x - a.ex[int(j)]) * a.dy[int(j)] - (b.y - a.ey[int(j)]) * a.dx[int(j)])
}

chase :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, j: f64, n: f64) {
	d, x, y: f64
	x = a.ex[int(j)]
	y = a.ey[int(j)]
	d = dist(w, x, y, b.x, b.y)
	if n >= d {
		eventPoint(w, a, j, b.x, b.y)
	} else {
		eventPoint(w, a, j, x + (b.x - x) / d * n, y + (b.y - y) / d * n)
	}
}

gadget :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j: f64
	if s == PRIMARY {
		if roll(w) {
			j = schedule(w, a, c, id_sticky, t + f64(0.2))
			aimPoint(w, a, b, j)
			a.v1[int(j)] = t
			a.v2[int(j)] = b.x
			a.v3[int(j)] = b.y
			a.v4[int(j)] = gap(w, a, b)
		}
	} else if s == SECONDARY {
		j = repeat(w, a, c, id_gate, t, 20, STEP, 0, f64(0.2))
		aimPoint(w, a, b, j)
		a.v1[int(j)] = t
		a.v2[int(j)] = (roll(w) ? 1.0 : 0.0)
	} else if roll(w) {
		j = repeat(w, a, c, id_dome, t, s == ULTIMATE ? 10 : 5, f64(0.5))
		eventPoint(w, a, j, b.x, b.y)
	}
	return true
}

crossed :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, i: f64, next: f64, self: f64) -> bool {
	after, before, position: f64
	position = along(w, a, b, j)
	before = i == 1 ? position - a.v3[int(j)] : (self != 0 ? a.v4[int(j)] : a.v5[int(j)])
	after = position - next
	if self != 0 {
		a.v4[int(j)] = after
	} else {
		a.v5[int(j)] = after
	}
	return living(w, b, t) && before * after <= 0 && (before != 0 || a.v3[int(j)] == 0) && across(w, a, b, j) <= 200
}

gideon :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	bonus, center, comet, j: f64
	if s == ULTIMATE {
		if a.aug == id_abyssal_mantle {
			protect(w, a, amount(w, a, a, a.field_Cast_shield), t + 4, t)
		}
		j = schedule(w, a, c, id_black_hole, t + f64(0.25), 14, f64(0.25), t + f64(2.75))
		eventPoint(w, a, j, a.x, a.y)
	} else if s == SECONDARY {
		travel(w, a, b, 725 + 75 * a.rank[int(s)])
		a.portalMana = spellValue(w, a, s)
		a.portalUntil = t + 8
	} else {
		bonus = a.portalUntil > t ? a.portalMana : 0
		comet = (s == ALTERNATE ? 1.0 : 0.0)
		if comet != 0 {
			refundSkill(w, a, s, t, 1 - f64(1) / (1 + (a.maxMana + bonus) / 10000))
		}
		if roll(w) && living(w, b, t) {
			center = comet != 0 ? 0 : amount(w, a, b, a.field_Center_hit_bonus)
			if strike(w, a, b, t, c, 0, 1, center + bonus * (comet != 0 ? f64(0.02) : f64(0.05))) != 0 &&
				comet != 0 {
				slow(w, b, t, f64(0.4), f64(1.5))
			}
		}
	}
	return true
}

clearAntiHeal :: proc "contextless" (w: ^World, a: ^Actor) {
	a.nullifiedUntil = 0
	a.oathUntil = a.nullifiedUntil
	a.smallBlight = a.oathUntil
	a.blight = a.smallBlight
}

greystone :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j, n: f64
	if s == PRIMARY {
		repeat(w, a, c, id_whirl, t, 8, f64(0.5))
	} else if s == SECONDARY {
		a.flameRow = row(w, a, s)
		a.flameUntil = t + 5
	} else if s == ALTERNATE {
		travel(w, a, b, gap(w, a, b))
		if roll(w) && areaHit(w, a, b, t, 350) && strike(w, a, b, t, c) != 0 {
			refundSkill(w, a, s, t, f64(0.3))
			speed(w, a, t, f64(0.25), f64(2.5))
		}
	} else {
		n = (f64(0.12) + f64(0.02) * a.rank[int(s)]) * a.maxHp * (1 + f64(1.5) * (1 - fraction(w, a)))
		clearAntiHeal(w, a)
		a.stoneUntil = t + f64(2.5)
		a.hidden = a.stoneUntil
		j = repeat(w, a, c, id_stone, t, 1, f64(2.5))
		a.v1[int(j)] = n
	}
	return true
}

fire :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, k: f64, factor: f64 = 1, extra: f64 = 0) {
	j: f64
	if strike(w, a, b, t, c, k, factor, extra) == 0 {
		return
	}
	if a.castSlot[int(c)] == ALTERNATE && k == 0 && a.aug == id_hold_this {
		a.molotovBonus += 5
	}
	if a.slickUntil > t {
		if a.igniteUntil == 0 {
			schedule(w, a, c, id_ignite, t + 1)
		}
		a.igniteUntil = t + 3
		a.ignitions = a.slick
	}
	if a.oilUntil > t && dist(w, a.oilX, a.oilY, b.x, b.y) <= 350 && a.oilBurning == 0 {
		a.oilBurning = 1
		a.oilUntil = t + 5
		j = schedule(w, a, c, id_oil, t + f64(0.5), 10, f64(0.5))
		eventPoint(w, a, j, a.oilX, a.oilY)
	}
}

iggy :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j, x, y: f64
	if s == PRIMARY {
		a.turrets += 1
		j = schedule(w, a, c, id_turret, t + 1)
		a.v1[int(j)] = a.turrets
		eventPoint(w, a, j, a.x, a.y)
	} else if s == SECONDARY {
		if roll(w) && strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.25) + f64(0.05) * a.rank[int(s)], 5)
		}
		a.oilX = b.x
		a.oilY = b.y
		a.oilUntil = t + 5
		a.oilBurning = 0
	} else if s == ALTERNATE {
		x = b.x
		y = b.y
		if a.aug == id_hold_this && a.molotovBonus == 0 {
			a.molotovBonus = 5 * a.cond_molotovHits
		}
		if roll(w) {
			fire(w, a, b, t, c, 0, 1, a.molotovBonus)
		}
		j = repeat(w, a, c, id_molotov, t, 5, f64(0.5))
		eventPoint(w, a, j, x, y)
	} else {
		a.infernoUntil = t + 3
		speed(w, a, t, f64(0.15) + f64(0.05) * a.rank[int(s)], 3)
		repeat(w, a, c, id_inferno, t, 6, f64(0.5), 1)
	}
	return true
}

secondEvent :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, s: f64, i: f64, tag: f64) -> bool {
	ally, bonus, d, dome, enemy, k, n, next, other, r, target, x, y: f64
	if tag == id_prayer {
		if a.hp == 0 {
			return false
		}
		heal(w, a, spellValue(w, a, s) / 7, t, 1)
		if i == 7 {
			heal(w, a, spellValue(w, a, s, 1), t, 1)
			speed(w, a, t, f64(0.4), f64(1.5))
		}
	} else if tag == id_church {
		heal(w, a, spellValue(w, a, s, 2) / 11, t, 1)
	} else if tag == id_seeking_book {
		if a.v2[int(j)] == 0 && t >= a.v1[int(j)] { return false }
		x, y = a.ex[int(j)], a.ey[int(j)]
		d = dist(w, x, y, b.x, b.y)
		found := living(w, b, t) && (a.v3[int(j)] != 0 || d <= 300)
		a.v3[int(j)] = found ? 1 : 0
		if found {
			if a.v2[int(j)] == 0 { a.v2[int(j)] = t + f64(2.5) }
			step := STEP * a.baseSpeed
			if step >= d {
				x, y = b.x, b.y
			} else {
				x += (b.x - x) / d * step
				y += (b.y - y) / d * step
			}
			eventPoint(w, a, j, x, y)
		}
		if (found && x == b.x && y == b.y) || (a.v2[int(j)] != 0 && t >= a.v2[int(j)]) {
			k = schedule(w, a, c, id_book, t + f64(0.5), 5, f64(0.5))
			eventPoint(w, a, k, x, y)
			return false
		}
	} else if tag == id_book {
		if inZone(w, a, b, t, j, 70 * i) && strike(w, a, b, t, c, 1) != 0 {
			weakenTome(w, b, t, a.rank[int(s)], 0)
		}
	} else if tag == id_gate {
		next = 1750 * min(1, (t - a.v1[int(j)] - f64(0.2)) / f64(1.2))
		if crossed(w, a, a, t, j, i, next, 1) {
			decay(w, a, t, f64(0.5), f64(2.5))
		}
		if a.v2[int(j)] != 0 && crossed(w, a, b, t, j, i, next, 0) {
			a.v2[int(j)] = 0
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c)
		}
		a.v3[int(j)] = next
	} else if tag == id_sticky {
		x = a.v2[int(j)]
		y = a.v3[int(j)]
		enemy = (living(w, b, t) && across(w, a, b, j) <= 75 && along(w, a, b, j) >= 0 && along(w, a, b, j) <= a.v4[int(j)] ? 1.0 : 0.0)
		ally = 0
		if enemy == 0 {
			d = living(w, b, t) ? dist(w, b.x, b.y, x, y) : infinity()
			other = living(w, a, t) ? dist(w, a.x, a.y, x, y) : infinity()
			enemy = (d <= 240 && d <= other ? 1.0 : 0.0)
			ally = (enemy == 0 && other <= 240 ? 1.0 : 0.0)
		}
		k = schedule(w, a, c, id_mine, a.v1[int(j)] + f64(2.7))
		eventPoint(w, a, k, x, y)
		a.v3[int(k)] = ally
		a.v1[int(k)] = a.v3[int(k)]
		a.v2[int(k)] = enemy
		if enemy != 0 {
			a.mine = k
		}
	} else if tag == id_mine {
		if a.mine == j {
			a.mine = 0
		}
		r = 350 * (a.aug == id_blast_zone ? f64(1.35) : 1)
		if living(w, b, t) && (a.v2[int(j)] != 0 ||
			(a.v3[int(j)] != 0 ? (gap(w, a, b) <= r ? 1.0 : 0.0) : (inZone(w, a, b, t, j, r) ? 1.0 : 0.0)) != 0) {
			strike(w, a, b, t, c, 0, 1, 0, 0, 0, a.v1[int(j)] != 0 ? a.field_Empowered_mine : row(w, a, s))
		}
	} else if tag == id_dome {
		dome = (s == ULTIMATE ? 1.0 : 0.0)
		if dome == 0 && inZone(w, a, b, t, j, a.attackReach) {
			chase(w, a, b, j, f64(0.5) * a.baseSpeed * (a.aug == id_auto_lock_amp ? f64(1.2) : 1))
		}
		r = dome != 0 ? 500 + 75 * min(i, 4) : 300
		if inZone(w, a, b, t, j, r) && strike(w, a, b, t, c, 0, f64(1) / a.count[int(j)]) != 0 {
			n = dome != 0 ? f64(0.5) : f64(0.3)
			if !(b.slowUntil > t && b.slow > n) {
				slow(w, b, t, n, dome != 0 ? f64(0.5) : 1)
			}
			if dome != 0 {
				b.tesla = min(10, (b.teslaUntil > t ? b.tesla : 0) + 1)
				b.teslaUntil = t + 3
			}
		}
	} else if tag == id_black_hole {
		if inZone(w, a, b, t, j, 950) && strike(w, a, b, t, c, 0, f64(1) / 14) != 0 && displaceable(w, b, t) {
			displaceXY(w, b, a.ex[int(j)], a.ey[int(j)], 70)
		}
	} else if tag == id_whirl {
		bonus = (a.aug == id_close_cut && a.cond_augment_greystone_close_cut_active == 0 ? 1.0 : 0.0)
		if areaHit(w, a, b, t, 550) && strike(w, a, b, t, c, 0, (bonus != 0 ? f64(1.2) : 1) / 8) != 0 {
			b.whirl = min(4, (b.whirlUntil > t ? b.whirl : 0) + 1)
			b.whirlUntil = t + 4
			b.whirlShred = b.whirl * (f64(0.03) + f64(0.01) * a.rank[int(s)])
		}
	} else if tag == id_stone {
		heal(w, a, a.v1[int(j)], t, 1, 1)
		if areaHit(w, a, b, t, a.aug == id_imperial_soul ? 660 : 550) {
			strike(w, a, b, t, c)
		}
	} else if tag == id_turret {
		if a.turrets - a.v1[int(j)] < (a.aug == id_turret_maniac ? 4 : 3) {
			target = (inZone(w, a, b, t, j, 1500) ? 1.0 : 0.0)
			if target != 0 {
				fire(w, a, b, t, c, 0)
			}
			next = a.at[int(j)] + (target != 0 || a.infernoUntil > t ? f64(1) / f64(1.4) : 1)
			k = schedule(w, a, c, id_turret, next)
			a.v1[int(k)] = a.v1[int(j)]
			eventPoint(w, a, k, a.ex[int(j)], a.ey[int(j)])
		}
	} else if tag == id_oil {
		if inZone(w, a, b, t, j, 350) {
			strike(w, a, b, t, c, 0, 1, 0, 0, 0, row(w, a, SECONDARY, 1))
		}
	} else if tag == id_molotov {
		if inZone(w, a, b, t, j, 350) {
			fire(w, a, b, t, c, 1, f64(0.2))
		}
	} else if tag == id_inferno {
		if areaHit(w, a, b, t, 550) {
			fire(w, a, b, t, c, 1, f64(1) / 6)
			if i == 6 {
				fire(w, a, b, t, c, 0, 1, amount(w, a, b, a.field_Final_blast_bonus))
			}
		}
	} else if tag == id_ignite {
		if t <= a.igniteUntil && b.hp != 0 {
			strike(w, a, b, t, c, 0, a.ignitions, 0, 0, 0, a.passive)
		}
		if t + 1 <= a.igniteUntil && b.hp != 0 {
			schedule(w, a, c, id_ignite, t + 1)
		} else {
			a.igniteUntil = 0
		}
	} else {
		w.fault = id_second_event
	}
	return true
}
