package duels

sparrow :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j, n: f64
	if s == PRIMARY {
		j = repeat(w, a, c, id_hail, t, 8, f64(2.5) / 8)
		eventPoint(w, a, j, b.x, b.y)
	} else if s == SECONDARY {
		a.hidden = t + f64(1.5)
		speed(w, a, t, spellValue(w, a, s, 1) / 100, f64(1.5))
		repeat(w, a, c, id_quiver, t, 1, f64(1.5))
	} else if s == ALTERNATE {
		repeat(w, a, c, id_arrow, t, 1, 1, 1)
	} else {
		n = a.rowHits[int(row(w, a, s))]
		a.volleyUntil = t + f64(3.625)
		repeat(w, a, c, id_volley, t, n, f64(3.5) / n, 1)
	}
	return true
}

terra :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	empowered, j: f64
	if s == ULTIMATE {
		if areaHit(w, a, b, t, 1650) && !(blocked(w, a, b, t, c)) {
			slow(w, b, t, f64(0.6), 2)
			b.slowDuration = 2
		}
		if a.aug == id_hersirs_will {
			repeat(w, a, c, id_hersir, t, 2 * (7 + a.rank[int(s)]), f64(0.5))
		}
		return false
	}
	empowered = (a.hersir >= 5 ? 1.0 : 0.0)
	if empowered != 0 {
		a.hersir = 0
	}
	if s == PRIMARY {
		j = repeat(w, a, c, id_ruthless, t, empowered != 0 ? 3 : 2, f64(0.375), 0, 0)
		aimPoint(w, a, b, j)
	} else if s == SECONDARY {
		if roll(w) && living(w, b, t) && strike(w, a, b, t, c) != 0 {
			b.rendUntil = t + f64(4.5)
			b.rend = f64(0.175) + a.rank[int(s)] * f64(0.025)
			if empowered != 0 {
				if b.hp != 0 && !(blocked(w, a, b, t, c)) {
					control(w, a, b, t, id_root, f64(1.5))
				}
			} else {
				slow(w, b, t, f64(0.4), f64(1.5))
			}
		}
	} else {
		a.immuneUntil = max(a.immuneUntil, t + f64(1.25))
		if a.aug == id_iron_resolve {
			a.ironResolveUntil = t + f64(1.25)
			a.ironResolve = f64(0.225) + f64(0.025) * a.rank[int(s)]
		}
		j = repeat(w, a, c, id_charge, t, 1, f64(1.25), 1)
		a.v1[int(j)] = empowered
	}
	return true
}

growth :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, x: f64, y: f64) {
	i, j, k: f64
	j = repeat(w, a, c, id_growth, t, 4, f64(0.5))
	eventPoint(w, a, j, x, y)
	for i = 0; i < 4; i += 1 {
		k = row(w, a, ALTERNATE, i)
		if a.kind[int(k)] == HEAL {
			a.v1[int(j)] = k
			break
		}
	}
}

patch :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, j: f64) {
	if inZone(w, a, b, t, j, 400) && a.v1[int(j)] == 0 {
		a.v1[int(j)] = 1
		if strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.35), f64(0.75))
		}
	}
	if a.hp != 0 && dist(w, a.x, a.y, a.ex[int(j)], a.ey[int(j)]) <= 400 {
		speed(w, a, t, f64(0.12), f64(0.75))
	}
}

fey :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j, k, n, visited, x, y: f64
	x = b.x
	y = b.y
	if s == PRIMARY {
		visited = (living(w, b, t) ? 1.0 : 0.0)
		if visited != 0 && strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.35), f64(0.75))
		}
		if a.hp != 0 && dist(w, a.x, a.y, x, y) <= 400 {
			speed(w, a, t, f64(0.12), f64(0.75))
		}
		j = repeat(w, a, c, id_patch, t, 39, STEP)
		eventPoint(w, a, j, x, y)
		a.v1[int(j)] = visited
		a.setupUntil = t + 1
	} else if s == ALTERNATE {
		growth(w, a, b, t, c, x, y)
		a.setupUntil = t + 2
		a.growth = a.setupUntil
		a.growthX = x
		a.growthY = y
	} else if s == SECONDARY {
		if roll(w) {
			n = a.nettleUntil > t ? a.nettles : 0
			if strike(w, a, b, t, c, 0, 1 + f64(0.2) * n) != 0 {
				a.mana = min(a.maxMana, a.mana + a.cost[int(s)] * f64(0.4))
				a.nettleUntil = t + 8
				a.nettles = min(n + 1, 4)
				if a.aug == id_natural_infusion {
					a.infusionStacks = infusionCount(w, a, t) + 1
					a.infusionUntil = t + 6
				}
			}
		}
	} else if roll(w) {
		if a.growth > t + a.delay[int(s)] && dist(w, b.x, b.y, a.growthX, a.growthY) <= 450 &&
			dist(w, a.x, a.y, a.growthX, a.growthY) <= 1300 {
			x = a.growthX
			y = a.growthY
		}
		if living(w, b, t) {
			k = b.pendingHits
			if !has_room(w, k, len(b.impactAt)) { return true }
			b.impactAt[int(k)] = t + a.delay[int(s)]
			b.impactX[int(k)] = x
			b.impactY[int(k)] = y
			b.impactID[int(k)] = c
			b.pendingHits += 1
		}
	}
	return true
}

flyTrap :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, x: f64, y: f64) {
	if !(living(w, b, t)) || dist(w, b.x, b.y, x, y) > 1600 || blocked(w, a, b, t, c) {
		return
	}
	strike(w, a, b, t, c)
	if b.hp == 0 {
		return
	}
	lock(w, a, b, t, c, ULTIMATE)
	if displaceable(w, b, t) {
		b.x = x
		b.y = y
	}
}

twinblast :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	n: f64
	if s == PRIMARY {
		repeat(w, a, c, id_vaporize, t, 2, STEP)
	} else if s == ALTERNATE {
		if a.restock <= t {
			a.grenades = a.aug == id_grenadier ? 3 : 2
			a.restock = t + a.cooldown[int(s)]
		}
		a.grenades -= 1
		a.cd[ALTERNATE] = a.grenades != 0 ? t : a.restock
		if roll(w) && !(shieldBlocks(w, a, b, t, EFFECT)) && living(w, b, t) && strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.4), 1)
		}
	} else if s == SECONDARY {
		travel(w, a, b, gap(w, a, b) < 800 ? -400 : 400)
		if a.aug == id_grenadier && a.restock != 0 && a.grenades < 3 {
			a.grenades += 1
			if a.grenades == 3 {
				a.restock = 0
			}
			a.cd[ALTERNATE] = t
		}
	} else {
		n = a.rowHits[int(row(w, a, s))]
		repeat(w, a, c, id_ventilate, t, n, f64(3) / n, 1)
	}
	return true
}

bats :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, i: f64) -> bool {
	cost: f64
	cost = a.cost[ULTIMATE] + 5 * i
	if !(areaHit(w, a, b, t, 1100)) || i != 0 && a.mana < cost {
		return false
	}
	if i != 0 {
		a.mana -= cost
	}
	if strike(w, a, b, t, c) != 0 {
		heal(w, a, spellAmount(w, a, a, ULTIMATE, 1), t, 1)
	}
	a.cd[ULTIMATE] = t + a.cooldown[ULTIMATE]
	return true
}

valmont :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	split: f64
	if s == PRIMARY {
		repeat(w, a, c, id_rupture, t, 5, f64(0.15))
	} else if s == SECONDARY {
		if roll(w) && strike(w, a, b, t, c) != 0 {
			haste(w, a, t, 15 + 5 * a.rank[int(s)], 4)
		}
	} else if s == ALTERNATE {
		if !(roll(w)) || blocked(w, a, b, t, c) {
			return true
		}
		split = (a.aug == id_vein_splitter ? 1.0 : 0.0)
		a.gripEnd = t + 3
		b.gripUntil = a.gripEnd
		a.gripUntil = b.gripUntil
		a.grip = 5 + 5 * a.rank[int(s)]
		b.grip = -a.grip
		if split == 0 && b.immuneUntil <= t {
			b.ground = 1
			b.gripDebuff = b.ground
			b.debuffUntil = max(t + 3, b.debuffUntil)
		}
		if split == 0 || living(w, b, t) {
			slow(w, b, t, f64(0.25), 3)
			repeat(w, a, c, id_grip, t, 6, f64(0.5))
		}
	} else if bats(w, a, b, t, c, 0) {
		repeat(w, a, c, id_bats, t, 60, 1)
	}
	return true
}

wraith :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	damage, i, j, k, marked, x, y: f64
	if s == PRIMARY {
		if !(roll(w)) {
			return true
		}
		if living(w, b, t) && !(shieldBlocks(w, a, b, t, EFFECT)) && strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.4), f64(1.5))
			a.nanites = t + f64(3.5)
		}
		if a.nanites > t && b.hp != 0 && a.cost[ALTERNATE] <= a.mana {
			a.snipeUntil = a.nanites
		}
	} else if s == ALTERNATE {
		a.snipeUntil = 0
		if !(roll(w)) || gap(w, a, b) > 2600 || shieldBlocks(w, a, b, t, EFFECT) {
			return true
		}
		marked = (a.nanites > t ? 1.0 : 0.0)
		damage = strike(w, a, b, t, c)
		if damage != 0 {
			heal(w, a, damage * blessLife(w, a, t) / 100, t, 1)
			if marked != 0 {
				a.nanites = 0
				if a.field_Mark_detonation != 0 {
					strike(w, a, b, t, c, 0, 1, 0, 0, 0, a.field_Mark_detonation)
				}
			}
			if marked != 0 || b.hp == 0 {
				refundSkill(w, a, s, t, f64(0.75))
				a.mana = min(a.maxMana, a.mana + f64(0.35) * a.cost[int(s)])
				if b.hp != 0 && a.mana >= a.cost[int(s)] {
					a.snipeUntil = a.cd[ALTERNATE] + STEP
				}
			}
		}
	} else if s == SECONDARY {
		repeat(w, a, c, id_surprise, t, 1, f64(0.375))
	} else if gap(w, a, b) <= 1450 + 100 * a.rank[int(s)] && !(blocked(w, a, b, t, c)) {
		x = b.x
		y = b.y
		for i = max(0, b.trail - 17); i < b.trail; i += 1 {
			k = f64(i64(i) % i64(17))
			if b.trailTime[int(k)] >= t - 2 {
				x = b.trailX[int(k)]
				y = b.trailY[int(k)]
				break
			}
		}
		j = repeat(w, a, c, id_rewind, t, 1, f64(1.5))
		eventPoint(w, a, j, x, y)
	}
	return true
}

yin :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	if s == PRIMARY {
		travel(w, a, b, 1350)
		if gap(w, a, b) <= 100 && roll(w) && strike(w, a, b, t, c) != 0 {
			a.storm = min(6, (a.stormUntil > t ? a.storm : 0) + 2)
			a.stormUntil = t + 3
			slow(w, b, t, f64(0.9), 1)
		}
	} else if s == ALTERNATE {
		a.whipUntil = t + f64(0.8)
		if areaHit(w, a, b, t, 500) && strike(w, a, b, t, c) != 0 && displaceable(w, b, t) {
			displace(w, b, a, -300)
		}
	} else if s == SECONDARY {
		a.lashUntil = t + (a.aug == id_storm_of_salvation ? 7 : 6)
	} else {
		a.galeUntil = t + 5
		speed(w, a, t, f64(0.1), 5)
		repeat(w, a, c, id_gale, t, 40, STEP, 0, 0)
	}
	return true
}

zarus :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	thrust: f64
	if s == PRIMARY {
		a.guardUntil = t + f64(1.5)
		repeat(w, a, c, id_barrier, t, 1, f64(1.5), 1)
	} else if s == ALTERNATE {
		thrust = (gap(w, a, b) <= 550 ? 1.0 : 0.0)
		if thrust != 0 {
			refundSkill(w, a, s, t, a.aug == id_master_of_spears ? f64(1) / 3 : f64(0.6))
		}
		if gap(w, a, b) <= 2100 && roll(w) {
			strike(w, a, b, t, c, 0, (thrust != 0 ? f64(0.85) : 1) * (fraction(w, b) < f64(0.2) ? f64(1.8) : 1))
		}
	} else if s == SECONDARY {
		travel(w, a, b, 400)
		speed(w, a, t, f64(0.2), 1)
		haste(w, a, t, spellValue(w, a, s), f64(3.5))
	} else if !(blocked(w, a, b, t, c)) {
		travel(w, a, b, gap(w, a, b))
		a.gladiatorUntil = t + 5
		if living(w, b, t) {
			b.fenceX = b.x
			b.fenceY = b.y
			b.fenceRadius = 840
			b.fenceUntil = t + 4
		}
		strike(w, a, b, t, c)
	}
	return true
}

rotationEvent :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, s: f64, i: f64, tag: f64) -> bool {
	bonus, m, r, reach: f64
	r = a.rank[int(s)]
	if tag == id_hail {
		if inZone(w, a, b, t, j, 400) && strike(w, a, b, t, c, 0, f64(1) / 8) != 0 {
			slow(w, b, t, spellValue(w, a, s, 1) / 100, 1)
			stack(w, a, t)
		}
	} else if tag == id_quiver {
		haste(w, a, t, 20 + 5 * r, 6)
		a.quiverUntil = t + 6
		a.followCount = 0
	} else if tag == id_arrow {
		if roll(w) && living(w, b, t) {
			bonus = a.relentlessUntil > t ? a.relentless * f64(0.08) : 0
			if strike(w, a, b, t, c, 0, 1 + bonus) != 0 {
				stack(w, a, t)
			}
		}
	} else if tag == id_volley {
		reach = 1775 * (a.aug == id_inner_fury ? f64(1.1) : 1)
		if areaHit(w, a, b, t, reach) && roll(w) {
			m = critSpell(w, a, t, s)
			if strike(w, a, b, t, c, 0, m, 0, 0, (m > 1 ? 1.0 : 0.0)) != 0 {
				onHit(w, a, b, t, c, f64(0.3), (m > 1 ? 1.0 : 0.0))
			}
		}
	} else if tag == id_hersir {
		a.hersir = min(5, a.hersir + 1)
	} else if tag == id_ruthless {
		if (i == 1 || roll(w)) && areaHit(w, a, b, t, 500) && (i == 1 ||
			(b.x - a.x) * a.dx[int(j)] + (b.y - a.y) * a.dy[int(j)] >= 0) {
			if strike(w, a, b, t, c, 0, 1, i == 3 ? spellAmount(w, a, b, s, 1) : 0) != 0 {
				a.cd[PRIMARY] = max(t, a.cd[PRIMARY] - f64(0.1) * a.cooldown[int(s)])
			}
		}
	} else if tag == id_charge {
		if roll(w) && living(w, b, t) {
			travel(w, a, b, 1550)
			if gap(w, a, b) <= 100 && !(blocked(w, a, b, t, c)) {
				strike(w, a, b, t, c, 0, 1, 0, 0, 0, a.field_Maximum_charge)
				lock(w, a, b, t, c, s)
				if a.v1[int(j)] != 0 {
					protect(w, a, 5 + 60 * (r - 1) + a.maxHp * (f64(0.08) + f64(0.02) * r), t + f64(3.5), t)
				}
			}
		}
	} else if tag == id_patch {
		patch(w, a, b, t, c, j)
	} else if tag == id_growth {
		if inZone(w, a, b, t, j, 400) {
			strike(w, a, b, t, c, 0, f64(0.125))
			if i == 4 {
				strike(w, a, b, t, c, 0, f64(0.5))
			}
		}
		if a.v1[int(j)] != 0 && a.hp != 0 && dist(w, a.x, a.y, a.ex[int(j)], a.ey[int(j)]) <= 400 {
			heal(w, a, amount(w, a, a, a.v1[int(j)]) * (i == 4 ? f64(1.25) : f64(0.25)), t, 1)
		}
	} else if tag == id_vaporize {
		if roll(w) && areaHit(w, a, b, t, 1350 * (a.aug == id_amplified_burst ? f64(1.15) : 1)) &&
			!(shieldBlocks(w, a, b, t, EFFECT)) {
			if strike(w, a, b, t, c, 0, f64(0.5)) != 0 {
				onHit(w, a, b, t, c, f64(0.75))
			}
		}
	} else if tag == id_ventilate {
		if b.hp == 0 {
			return false
		}
		if areaHit(w, a, b, t, 1800) && roll(w) && !(shieldBlocks(w, a, b, t, EFFECT)) {
			if a.aug != id_spray_n_pray || i == 1 || f64(i64(i) % i64(5)) == 0 || roll(w) {
				criticalHit(w, a, b, t, c)
			}
		}
	} else if tag == id_rupture {
		if roll(w) && living(w, b, t) {
			scale := a.aug == id_rupturing_fangs ? f64(0.8) * (1 + f64(0.85) * (1 - fraction(w, b))) : 1
			strike(w, a, b, t, c, 0, scale)
		}
	} else if tag == id_grip {
		if a.gripUntil < t || b.hp == 0 || gap(w, a, b) > 1600 {
			return false
		}
		if living(w, b, t) {
			strike(w, a, b, t, c, 0, f64(1) / 6)
		}
	} else if tag == id_bats {
		return bats(w, a, b, t, c, i)
	} else if tag == id_surprise {
		a.hidden = min(t + 3, max(t + STEP, a.next))
		speed(w, a, t, spellValue(w, a, s) / 100, 3)
	} else if tag == id_rewind {
		if b.hp != 0 && b.immuneUntil <= t && b.stasis == 0 {
			b.x = a.ex[int(j)]
			b.y = a.ey[int(j)]
		}
	} else if tag == id_gale {
		if areaHit(w, a, b, t, 500) {
			slow(w, b, t, spellValue(w, a, s) / 100, STEP)
		}
	} else if tag == id_barrier {
		if roll(w) && areaHit(w, a, b, t, 550) {
			strike(w, a, b, t, c, 0, f64(2.5))
			lock(w, a, b, t, c, s)
		}
	} else {
		w.fault = id_rotation
	}
	return true
}
