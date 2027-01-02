package duels

import "base:intrinsics"

steel :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	adaptive, j, step: f64
	if s == PRIMARY {
		unstoppable(w, a, t + a.windup[int(s)])
		j = schedule(w, a, c, id_steel_rush, t + STEP, 3, STEP)
		aimPoint(w, a, b, j)
		a.v1[int(j)] = min(900, gap(w, a, b) + 250)
		a.v2[int(j)] = (roll(w) ? 1.0 : 0.0)
	} else if s == ALTERNATE {
		if roll(w) && areaHit(w, a, b, t, 550) && !(blocked(w, a, b, t, c)) {
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c)
		}
	} else if s == SECONDARY {
		adaptive = (a.aug == id_adaptive_force ? 1.0 : 0.0)
		if adaptive != 0 {
			spendCharge(w, a, t, SECONDARY)
		}
		a.wallDX = faceX(w, a, b)
		a.wallDY = faceY(w, a, b)
		step = min(300, gap(w, a, b) / 2)
		a.wallX = a.x + a.wallDX * step
		a.wallY = a.y + a.wallDY * step
		a.wallWidth = 500 * (adaptive != 0 ? f64(0.3) : 1)
		a.wallUntil = t + 4
		j = schedule(w, a, c, id_wall, t + STEP, 31, STEP)
		eventPoint(w, a, j, b.x, b.y)
		a.v1[int(j)] = a.wallUntil
	} else {
		a.airborne = t + a.windup[int(s)]
		j = schedule(w, a, c, id_steel_slam, a.airborne)
		eventPoint(w, a, j, a.x, a.y)
		chase(w, a, b, j, slamReach(w, a))
		a.v1[int(j)] = (roll(w) ? 1.0 : 0.0)
		a.v2[int(j)] = a.airborne
	}
	return true
}

follow :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	a.rushFocus = 1
	a.rushFollowUntil = t + f64(1.875)
}

rush :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, s: f64, i: f64) {
	d, step: f64
	step = a.v1[int(j)] * i / 3
	moveTo(w, a, a.ex[int(j)] + a.dx[int(j)] * step, a.ey[int(j)] + a.dy[int(j)] * step)
	if a.v2[int(j)] == 0 || !(living(w, b, t)) || across(w, a, b, j) > 150 {
		return
	}
	d = along(w, a, b, j)
	if a.v3[int(j)] == 0 {
		if d < step - a.v1[int(j)] / 3 - f64(1e-08) || d > step + f64(1e-08) {
			return
		}
		a.v3[int(j)] = 1
		a.v4[int(j)] = (displaceable(w, b, t) ? 1.0 : 0.0)
		if blocked(w, a, b, t, c) {
			return
		}
		lock(w, a, b, t, c, s)
		strike(w, a, b, t, c)
		follow(w, a, t)
	}
	if a.v4[int(j)] != 0 && b.hp != 0 && displaceable(w, b, t) && !(blocked(w, a, b, t, c)) && d <= step + 125 {
		b.x += a.dx[int(j)] * (step + 125 - d)
		b.y += a.dy[int(j)] * (step + 125 - d)
	}
}

grux :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	d, j: f64
	if s == PRIMARY {
		d = min(1800, max(600, gap(w, a, b)))
		j = repeat(w, a, c, id_grux_grab, t, 1, grabDelay(w, d), 1)
		aimPoint(w, a, b, j)
		a.v1[int(j)] = d
	} else if s == SECONDARY {
		a.rushUntil = t + 4 * STEP
		j = schedule(w, a, c, id_stampede, t + STEP, 4, STEP, a.rushUntil)
		aimPoint(w, a, b, j)
		a.v1[int(j)] = (roll(w) ? 1.0 : 0.0)
	} else if s == ULTIMATE {
		haste(w, a, t, amount(w, a, a, a.field_Attack_speed____), 6 + 2 * a.rank[int(s)])
		if areaHit(w, a, b, t, 550) {
			lock(w, a, b, t, c, s)
		}
	} else if roll(w) && areaHit(w, a, b, t, 450) && !(blocked(w, a, b, t, c)) {
		strike(w, a, b, t, c)
		heal(w, a, amount(w, a, b, a.field_Heal_per_target), t, 1)
		onHit(w, a, b, t, c)
		onHit(w, a, b, t, c)
	}
	return true
}

stampede :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, i: f64) {
	d, dx, dy, shift, x, y: f64
	if i == 1 {
		return
	}
	d = (i - 1) * 450
	x = a.ex[int(j)]
	y = a.ey[int(j)]
	dx = a.dx[int(j)]
	dy = a.dy[int(j)]
	moveTo(w, a, x + dx * d, y + dy * d)
	if a.v1[int(j)] == 0 {
		return
	}
	if !(living(w, b, t)) {
		a.v3[int(j)] = 0
		return
	}
	if a.v2[int(j)] == 0 {
		if !(path(w, x, y, dx, dy, b, d - 450, d, 150)) {
			return
		}
		a.v2[int(j)] = 1
		if blocked(w, a, b, t, c) {
			return
		}
		a.v3[int(j)] = (displaceable(w, b, t) ? 1.0 : 0.0)
		strike(w, a, b, t, c)
		slow(w, b, t, f64(0.45), f64(1.5))
	}
	if a.v3[int(j)] != 0 {
		if b.hp == 0 || !(displaceable(w, b, t)) || !(path(w, x, y, dx, dy, b, d - 450 - 150, d, 150)) {
			a.v3[int(j)] = 0
			return
		}
		shift = (a.x - b.x) * dx + (a.y - b.y) * dy
		b.x += dx * shift
		b.y += dy * shift
	}
}

pop :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64) {
	boosted, radius, ref: f64
	radius = 520 * (1 + (a.aug == id_the_gloom ? f64(0.25) * min(1, (t - a.bubbleAt) / 3) : 0))
	if dist(w, a.bubbleX, a.bubbleY, b.x, b.y) > radius {
		return
	}
	a.pop = 0
	boosted = (t - a.bubbleAt >= f64(1.1) ? 1.0 : 0.0)
	ref = boosted != 0 ? a.field_Amplified_burst : a.field_Early_burst
	if living(w, b, t) && strike(w, a, b, t, c, 0, 1, 0, 0, 0, ref) != 0 && boosted != 0 {
		slow(w, b, t, f64(0.35) + f64(0.05) * a.rank[SECONDARY], 1)
	}
	if (a.eternal == id_pilow || a.eternal == id_lotus || a.eternal == id_exarch) &&
		dist(w, a.bubbleX, a.bubbleY, a.x, a.y) <= radius {
		heal(w, a, amount(w, a, a, a.field_Divine_bubble_healing), t, 1)
	}
	a.mana = min(a.maxMana, a.mana + 30)
}

ikra :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	dealt, movable: f64
	if s == SECONDARY {
		a.bubbleX = b.x
		a.bubbleY = b.y
		a.bubbleAt = t
		if living(w, b, t) {
			slow(w, b, t, f64(0.2), f64(1.1))
		}
		if a.aug == id_the_gloom && a.hp != 0 && gap(w, a, b) <= 520 {
			a.hidden = max(a.hidden, min(a.next, t + f64(0.75)))
		}
		a.pop = c
	} else if s == ALTERNATE {
		if roll(w) {
			if a.pop != 0 {
				pop(w, a, b, t, a.pop)
			}
			strike(w, a, b, t, c)
		}
	} else if s == PRIMARY {
		if roll(w) {
			movable = (displaceable(w, b, t) ? 1.0 : 0.0)
			lock(w, a, b, t, c, s)
			dealt = strike(w, a, b, t, c)
			if dealt != 0 && a.aug == id_undertow {
				a.cd[PRIMARY] = max(t, a.cd[PRIMARY] - f64(1.5))
				if movable == 0 {
					return true
				}
				repeat(w, a, c, id_undertow, t, 10, STEP)
			}
			if (a.eternal == id_knell || a.eternal == id_krix || a.eternal == id_idrisil) {
				heal(w, a, dealt, t, 1)
			}
		}
	} else {
		repeat(w, a, c, id_bubble, t, 1, 1, 1)
	}
	return true
}

frostbite :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, factor: f64) {
	remaining: f64
	if blocked(w, a, b, t, c) {
		return
	}
	b.frostbite = t + 1
	remaining = b.slowDuration != 0 ? (b.slowUntil - t) / b.slowDuration : 1
	if !(b.slowUntil > t && b.slow * remaining > f64(0.12)) {
		slow(w, b, t, f64(0.12), 1)
	}
	if b.frostTick <= t {
		b.frostTick = t + f64(0.5)
		strike(w, a, b, t, c, 0, factor, 0, 0, 0, a.field_Frostbite_tick)
	}
}

kaelen :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	frozen, j, n, x, y: f64
	x = b.x
	y = b.y
	if s == ULTIMATE {
		if a.aug == id_last_winter && a.hp > 0 && gap(w, a, b) <= 550 {
			speed(w, a, t, f64(0.2), 3)
		}
		j = repeat(w, a, c, id_winter, t, 1, f64(1.5), 1)
		eventPoint(w, a, j, x, y)
		return true
	}
	if s == PRIMARY {
		a.channelUntil = t + f64(3.5)
		n = a.rowHits[int(row(w, a, s))]
		repeat(w, a, c, id_razorstorm, t, n, f64(3.5) / n)
	} else if s == SECONDARY {
		travel(w, a, b, 900)
		if roll(w) {
			frozen = (b.frostbite > t ? 1.0 : 0.0)
			if strike(w, a, b, t, c, 0, frozen != 0 ? f64(1.75) : 1) != 0 {
				slow(w, b, t, f64(0.25), f64(1.2))
				if frozen != 0 {
					control(w, a, b, t, id_root, f64(1.2))
				}
			}
		}
	} else if roll(w) && !(blocked(w, a, b, t, c)) {
		lock(w, a, b, t, c, s)
		slow(w, b, t, f64(0.5), f64(1.5))
		strike(w, a, b, t, c)
	}
	j = repeat(w, a, c, id_frostbite, t, 11, f64(0.5), 0, 0)
	eventPoint(w, a, j, x, y)
	return true
}

kallari :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j: f64
	if s == ALTERNATE {
		if roll(w) && strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.4), 1)
		}
	} else if s == PRIMARY {
		speed(w, a, t, f64(0.4), 6)
	} else if s == ULTIMATE {
		unstoppable(w, a, t + f64(0.375))
		j = repeat(w, a, c, id_guillotine, t, 2, STEP, 0, f64(0.25))
		aimPoint(w, a, b, j)
		a.v1[int(j)] = (roll(w) ? 1.0 : 0.0)
	} else if living(w, b, t) {
		travel(w, a, b, 900)
		strike(w, a, b, t, c, 0, a.deaths > t + f64(6.5) ? 2 : 1)
	}
	return true
}

kira :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	m: f64
	if s == SECONDARY {
		a.glide = min(5, (a.kiraUntil > t ? a.glide : 0) + 1)
		a.kiraUntil = t + 4
		if a.aug == id_lenore {
			a.ravenAt = t
		}
		travel(w, a, b, min(spellValue(w, a, s), max(0, gap(w, a, b) - a.attackReach)))
	} else if s == ALTERNATE {
		if roll(w) {
			m = critSpell(w, a, t, s)
			if strike(w, a, b, t, c, 0, m, 0, 0, (m > 1 ? 1.0 : 0.0)) != 0 {
				onHit(w, a, b, t, c, 1, (m > 1 ? 1.0 : 0.0))
			}
		}
	} else if s == ULTIMATE {
		slow(w, a, t, f64(0.3), f64(2.5))
		repeat(w, a, c, id_purge, t, 10, f64(0.25), 1)
	} else {
		return false
	}
	return true
}

kwang :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	retrieve: f64
	if s == PRIMARY {
		a.blade = 1
		a.bladeX = b.x
		a.bladeY = b.y
		if !(roll(w)) {
			a.bladeX -= 376 * faceY(w, a, b)
			a.bladeY += 376 * faceX(w, a, b)
		}
		if living(w, b, t) && dist(w, a.bladeX, a.bladeY, b.x, b.y) <= 300 && strike(w, a, b, t, c) != 0 {
			control(w, a, b, t, id_root, f64(1.45))
		}
	} else if s == ALTERNATE {
		if a.blade == 0 {
			protect(w, a, amount(w, a, a, a.field_Shield), t + f64(2.5), t)
		}
		if living(w, b, t) &&
			(a.blade != 0 ? (dist(w, a.bladeX, a.bladeY, b.x, b.y) <= 375 ? 1.0 : 0.0) : (gap(w, a, b) <= 550 ? 1.0 : 0.0)) != 0 {
			strike(w, a, b, t, c, 0, 1, 0, 0, 0, a.blade != 0 ? a.field_Blade_placed : row(w, a, s))
		}
	} else if s == SECONDARY {
		if a.blade != 0 {
			travelXY(w, a, a.bladeX, a.bladeY, 900)
		} else {
			travel(w, a, b, 900)
		}
		retrieve = (a.blade != 0 && dist(w, a.bladeX, a.bladeY, a.x, a.y) <= 300 ? 1.0 : 0.0)
		if retrieve == 0 && !(roll(w)) {
			return true
		}
		if areaHit(w, a, b, t, 350) && strike(w, a, b, t, c) != 0 && retrieve != 0 {
			control(w, a, b, t, id_stun, f64(0.5))
		}
		if retrieve != 0 {
			a.blade = 0
		}
	} else {
		repeat(w, a, c, id_blade, t, 1, f64(0.5), 1)
	}
	return true
}

sine :: proc "contextless" (w: ^World, initial_v: f64) -> f64 {
	v := initial_v
	k, x, z: f64
	x = v - floor((v + PI) / (2 * PI)) * (2 * PI)
	if x > f64(PI) / 2 {
		x = PI - x
	} else if x < -PI / 2 {
		x = -PI - x
	}
	z = x * x
	v = 1
	k = 24
	for k > 0 {
		v = 1 - z * v / (k * (k + 1))
		k -= 2
	}
	return v * x
}

legion :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j, x, y: f64
	if s == PRIMARY {
		if !(roll(w)) {
			return true
		}
		j = repeat(w, a, c, id_mines, t, 10, STEP)
		eventPoint(w, a, j, b.x, b.y)
		a.v1[int(j)] = rand(w) * 2 * PI
	} else if s == SECONDARY {
		x = a.x
		y = a.y
		a.immuneUntil = t + f64(0.5)
		if areaHit(w, a, b, t, 400) && strike(w, a, b, t, c, 1) != 0 && displaceable(w, b, t) {
			displace(w, b, a, -250)
		}
		if a.aug == id_press_the_advantage {
			rally(w, a, t, x, y)
		} else {
			j = repeat(w, a, c, id_standard, t, 8, 1)
			eventPoint(w, a, j, x, y)
		}
	} else if s == ULTIMATE {
		j = repeat(w, a, c, id_legion, t, 18 + 6 * a.rank[int(s)], f64(0.25), 0, f64(0.75))
		eventPoint(w, a, j, b.x, b.y)
	} else {
		return false
	}
	return true
}

droneFire :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, casting: f64 = 0) {
	if strike(w, a, b, t, c) != 0 {
		b.mana = max(0, b.mana - b.maxMana * f64(0.06))
	}
}

zap :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if a.droneUntil > t && dist(w, b.x, b.y, a.droneX, a.droneY) <= a.droneRadius {
		droneFire(w, a, b, t, a.droneID)
	}
}

belica :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	extra, j, k, r: f64
	if s == SECONDARY {
		a.droneX = b.x
		a.droneY = b.y
		a.droneUntil = t + 12
		a.droneRadius = 1000
		a.droneID = c
		a.setupUntil = t + 2
		repeat(w, a, c, id_drone, t, 12, 1)
	} else if s == PRIMARY {
		a.setupUntil = t + 2
		if roll(w) {
			j = schedule(w, a, c, id_wave, t + f64(0.35), 4, STEP)
			aimPoint(w, a, b, j)
			a.v1[int(j)] = t
		}
	} else if s == ALTERNATE {
		if roll(w) {
			j = schedule(w, a, c, id_bomb, t + 1)
			eventPoint(w, a, j, b.x, b.y)
			k = schedule(w, a, c, id_bomb, t + f64(1.9))
			eventPoint(w, a, k, b.x, b.y)
			a.v1[int(k)] = 1
		}
	} else if roll(w) {
		r = a.rank[int(s)]
		extra = b.hasMana != 0 ? (b.maxMana - b.mana) * (f64(0.2) + f64(0.05) * r) : (b.maxHp - b.hp) * (f64(0.15) + f64(0.05) * r)
		lock(w, a, b, t, c, s)
		if strike(w, a, b, t, c, 0, 1, max(0, extra)) != 0 {
			zap(w, a, b, t)
			if b.hp == 0 && b.revivalAt == 0 {
				a.cd[ULTIMATE] = t
				a.resets += 1
			}
		}
	}
	return true
}

comboEvent :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, s: f64, i: f64, tag: f64) -> bool {
	angle, crash, d, damaged, end, extra, front, isolated, k, mult, r, radius, x, y: f64
	r = a.rank[int(s)]
	if tag == id_steel_rush {
		rush(w, a, b, t, j, c, s, i)
	} else if tag == id_steel_slam {
		if a.airborne != a.v2[int(j)] {
			return false
		}
		moveTo(w, a, a.ex[int(j)], a.ey[int(j)])
		crash = (a.aug == id_colossal_crash ? 1.0 : 0.0)
		if a.v1[int(j)] != 0 && areaHit(w, a, b, t, crash != 0 ? 770 : 700) && !(blocked(w, a, b, t, c)) {
			lock(w, a, b, t, c, s)
			if crash != 0 && displaceable(w, b, t) {
				displace(w, b, a, -200)
			}
			strike(w, a, b, t, c)
			follow(w, a, t)
		}
	} else if tag == id_wall {
		if a.wallUntil != a.v1[int(j)] || t >= a.wallUntil {
			return false
		}
		if living(w, b, t) && wallCross(w, a, a.ex[int(j)], a.ey[int(j)], b.x, b.y, t) {
			if !(blocked(w, a, b, t, c)) {
				strike(w, a, b, t, c)
				slow(w, b, t, (20 + 5 * r) / 100, 1)
			}
			return false
		}
		eventPoint(w, a, j, b.x, b.y)
	} else if tag == id_grux_grab {
		if roll(w) && living(w, b, t) &&
			path(w, a.x, a.y, a.dx[int(j)], a.dy[int(j)], b, 0, a.v1[int(j)], 150) &&
			!(blocked(w, a, b, t, c)) {
			lock(w, a, b, t, c, s)
			if displaceable(w, b, t) {
				displace(w, b, a, gap(w, a, b))
			}
			strike(w, a, b, t, c)
		}
	} else if tag == id_stampede {
		stampede(w, a, b, t, j, c, i)
	} else if tag == id_undertow {
		if b.ccUntil <= t || b.hp == 0 {
			return false
		}
		if displaceable(w, b, t) {
			displace(w, b, a, STEP * b.speed)
		}
	} else if tag == id_bubble {
		if roll(w) {
			lock(w, a, b, t, c, s)
			strike(w, a, b, t, c)
		}
	} else if tag == id_winter {
		cleanse(w, a, t)
		moveTo(w, a, a.ex[int(j)], a.ey[int(j)])
		landed := inZone(w, a, b, t, j, 550) && strike(w, a, b, t, c) != 0
		if landed {
			slow(w, b, t, f64(0.6), f64(1.5))
			if gap(w, a, b) <= 250 {
				control(w, a, b, t, id_root, f64(1.5))
			}
		}
		if a.aug == id_last_winter {
			shield_hp := amount(w, a, a, a.field_Landing_shield_before_hits)
			if landed { shield_hp += amount(w, a, a, a.field_Extra_shield_per_hero_hit) }
			protect(w, a, shield_hp, t + 4, t)
		}
		k = schedule(w, a, c, id_frostbite, t + f64(0.5), 14, f64(0.5))
		eventPoint(w, a, k, a.ex[int(j)], a.ey[int(j)])
	} else if tag == id_razorstorm {
		if areaHit(w, a, b, t, 450) {
			criticalHit(w, a, b, t, c)
		}
	} else if tag == id_frostbite {
		if (s == PRIMARY ? (areaHit(w, a, b, t, 400) ? 1.0 : 0.0) : (inZone(w, a, b, t, j, s == ULTIMATE ? 550 : 400) ? 1.0 : 0.0)) != 0 {
			frostbite(w, a, b, t, c, s == ULTIMATE ? 2 : 1)
		}
	} else if tag == id_guillotine {
		end = i * 450
		x = a.ex[int(j)]
		y = a.ey[int(j)]
		moveTo(w, a, x + a.dx[int(j)] * end, y + a.dy[int(j)] * end)
		if a.v1[int(j)] != 0 && living(w, b, t) &&
			path(w, x, y, a.dx[int(j)], a.dy[int(j)], b, end - 450, end, 150) {
			a.v1[int(j)] = 0
			strike(w, a, b, t, c, 0, 1 + f64(1.5) * (1 - fraction(w, b)))
		}
	} else if tag == id_purge {
		if areaHit(w, a, b, t, 800) && criticalHit(w, a, b, t, c, 0, f64(0.1)) != 0 {
			b.blight = t + 2
		}
	} else if tag == id_blade {
		if a.blade != 0 {
			moveTo(w, a, a.bladeX, a.bladeY)
			a.blade = 0
		}
		if areaHit(w, a, b, t, 550) && strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.4) + f64(0.1) * r, 2)
		}
	} else if tag == id_mines {
		radius = 220 * intrinsics.sqrt((i - 1) / 9)
		angle = a.v1[int(j)] + (10 - i) * PI * (3 - intrinsics.sqrt(f64(5)))
		x = a.ex[int(j)] + (a.side != 0 ? -1 : 1) * radius * sine(w, angle + f64(PI) / 2)
		y = a.ey[int(j)] + radius * sine(w, angle)
		d = dist(w, x, y, b.x, b.y)
		if abs(d - 180) < f64(1e-08) {
			w.fault = id_mine_distance
		}
		if living(w, b, t) && d <= 180 && strike(w, a, b, t, c, 0, a.v2[int(j)] != 0 ? f64(0.25) : 1) != 0 {
			a.v2[int(j)] = 1
			slow(w, b, t, f64(0.4), f64(1.5))
		}
	} else if tag == id_standard {
		if a.hp != 0 && dist(w, a.x, a.y, a.ex[int(j)], a.ey[int(j)]) <= 1500 {
			heal(w, a, spellValue(w, a, s), t, 1)
			speed(w, a, t, f64(0.08), 1)
		}
	} else if tag == id_legion {
		if inZone(w, a, b, t, j, 2000) {
			chase(w, a, b, j, 100)
		}
		if inZone(w, a, b, t, j, 300) {
			strike(w, a, b, t, c)
		}
	} else if tag == id_drone {
		if a.droneID != c {
			return false
		}
		if living(w, b, t) && dist(w, b.x, b.y, a.droneX, a.droneY) <= a.droneRadius {
			b.mana *= 1 - (f64(0.0125) + f64(0.0075) * r)
		}
	} else if tag == id_wave {
		front = 1300 * min(1, max(0, (t - a.v1[int(j)] - f64(0.35)) / f64(0.3)))
		d = along(w, a, b, j)
		if living(w, b, t) && d >= a.v2[int(j)] && d <= front && across(w, a, b, j) <= 145 {
			if !(blocked(w, a, b, t, c)) {
				damaged = strike(w, a, b, t, c)
				if b.hp != 0 {
					control(w, a, b, t, id_stun, f64(1.5))
				}
				if damaged != 0 {
					zap(w, a, b, t)
				}
			}
			return false
		}
		a.v2[int(j)] = front
		return front < 1300
	} else if tag == id_bomb {
		if inZone(w, a, b, t, j, 420) {
			isolated = (a.aug == id_devastating_bombs ? 1.0 : 0.0)
			extra = a.v1[int(j)] != 0 ? 80 + f64(0.3) * a.ap : 0
			mult = a.v1[int(j)] != 0 ? 0 : (isolated != 0 && a.bombFactor == 0 ? f64(1.15) : 1)
			if strike(w, a, b, t, c, 0, mult, extra * (isolated != 0 ||
				a.bombFactor != 0 ? f64(1.15) : 1)) != 0 {
				a.mana = min(a.maxMana, a.mana + 5 + r)
				zap(w, a, b, t)
			}
		}
	} else {
		w.fault = id_combo_event
	}
	return true
}
