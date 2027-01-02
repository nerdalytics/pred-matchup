package duels

// A cast (c) owns trigger flags shared by its hits. An event (j) stores
// delayed work for that cast and can repeat. Index zero means absent.
// For example, two ticks of one channel use the same cast for effects
// that may trigger only once. routes.odin dispatches the event tag.

newCast :: proc "contextless" (w: ^World, a: ^Actor, s: f64) -> f64 {
	c: f64
	if !has_room(w, a.serial + 1, len(a.castSlot)) { return 0 }
	a.serial += 1
	c = a.serial
	a.castSlot[int(c)] = s
	a.hide[int(c)] = 23
	a.procced[int(c)] = 0
	a.castDone[int(c)] = 0
	a.blockedState[int(c)] = 0
	a.added[int(c)] = 0
	return c
}

schedule :: proc "contextless" (w: ^World, a: ^Actor, c: f64, tag: f64, at: f64, count: f64 = 1, period: f64 = 0, until: f64 = 0, slot: f64 = -1) -> f64 {
	j, s: f64
	j = 1
	for j < len(a.event) && a.event[int(j)] != 0 {
		j += 1
	}
	if !has_room(w, j, len(a.event)) { return 0 }
	a.event[int(j)] = tag
	a.at[int(j)] = at
	a.count[int(j)] = count
	a.period[int(j)] = period
	a.owner[int(j)] = c
	a.bufferedEvent[int(j)] = 0
	a.cancelled[int(j)] = 0
	a.index[int(j)] = 0
	a.v8[int(j)] = 0
	a.v7[int(j)] = 0
	a.v6[int(j)] = 0
	a.v5[int(j)] = 0
	a.v4[int(j)] = 0
	a.v3[int(j)] = 0
	a.v2[int(j)] = 0
	a.v1[int(j)] = 0
	a.dy[int(j)] = 0
	a.dx[int(j)] = 0
	a.ey[int(j)] = 0
	a.ex[int(j)] = 0
	if until != 0 {
		s = slot >= 0 ? slot : a.castSlot[int(c)]
		if a.buffered[int(s)] != 0 {
			a.channelUntil = until
			a.bufferedEvent[int(j)] = 1
		} else {
			beginChannel(w, a, until, j)
		}
	}
	a.pending[int(a.queue)] = j
	a.queue += 1
	return j
}

repeat :: proc "contextless" (w: ^World, a: ^Actor, c: f64, tag: f64, t: f64, n: f64, dt: f64, channel: f64 = 0, delay: f64 = -1) -> f64 {
	at: f64
	at = t + (delay < 0 ? dt : delay)
	return schedule(w, a, c, tag, at, n, dt, channel != 0 ? at + dt * (n - 1) : 0)
}

eventPoint :: proc "contextless" (w: ^World, a: ^Actor, j: f64, x: f64, y: f64) {
	a.ex[int(j)] = x
	a.ey[int(j)] = y
}

inZone :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, r: f64) -> bool {
	return living(w, b, t) && dist(w, a.ex[int(j)], a.ey[int(j)], b.x, b.y) <= r
}

// Visit a snapshot of the queue. Callbacks can append events to the
// next tick without changing the order of the current tick. Every
// queued index owns a nonzero event slot, limiting both lists to 31.
timeline :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	c, i, j, n: f64
	if a.channel != 0 && (a.ccUntil > t || a.silenceUntil > t || a.stasis != 0) {
		interrupt(w, a, b, t)
	}
	if a.channel != 0 && (a.channelEnd <= t || a.channelUntil <= t) {
		a.channel = 0
	}
	if a.queue == 0 {
		return
	}
	n = a.queue
	for i = 0; i < n; i += 1 {
		a.running[int(i)] = a.pending[int(i)]
	}
	a.queue = 0
	for i = 0; i < n; i += 1 {
		j = a.running[int(i)]
		if a.bufferedEvent[int(j)] != 0 && a.stasis != 0 {
			a.event[int(j)] = 0
			continue
		}
		for a.cancelled[int(j)] == 0 && a.at[int(j)] <= t + f64(1e-08) && a.index[int(j)] < a.count[int(j)] && a.hp != 0 {
			a.index[int(j)] += 1
			c = a.owner[int(j)]
			if !(event(w, a, b, t, j, c, a.castSlot[int(c)], a.index[int(j)], a.event[int(j)])) {
				a.index[int(j)] = a.count[int(j)]
				break
			}
			a.at[int(j)] += a.period[int(j)]
		}
		if a.hp != 0 && a.cancelled[int(j)] == 0 && a.index[int(j)] < a.count[int(j)] {
			a.pending[int(a.queue)] = j
			a.queue += 1
		} else {
			if a.channel == j {
				a.channel = 0
				a.channelUntil = t
			}
			a.event[int(j)] = 0
		}
	}
}

cancelCasts :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	i: f64
	interrupt(w, a, b, t)
	a.channel = 0
	if a.shredder != 0 {
		stopShredder(w, a, t)
	}
	for i = 0; i < a.queue; i += 1 {
		a.event[int(a.pending[int(i)])] = 0
	}
	a.queue = 0
	a.channelUntil = t
	a.grenade = 0
	a.beamUntil = a.grenade
	a.swarmUntil = a.beamUntil
	a.curseAt = a.swarmUntil
	a.soulstormUntil = a.curseAt
	a.lance = a.soulstormUntil
	a.drums = a.lance
	a.cull = a.drums
	a.pendingHits = a.cull
	a.wallUntil = 0
	a.rushFocus = a.wallUntil
	a.gadgetFocusUntil = a.rushFocus
	a.setupUntil = a.gadgetFocusUntil
	a.drumstick = a.setupUntil
	a.droneUntil = a.drumstick
	a.pop = a.droneUntil
	a.mine = a.pop
	a.freeHeresies = 0
	a.fury = a.freeHeresies
	a.boulder = a.fury
	a.flightUntil = a.boulder
	a.highJumpUntil = a.flightUntil
	a.hoverUntil = a.highJumpUntil
	a.airborne = a.hoverUntil
	a.rushUntil = a.airborne
	a.arcaneEngine = 0
	a.tomes = a.arcaneEngine
	a.infusionUntil = a.tomes
	a.waveHits = a.infusionUntil
	a.pulled = a.waveHits
	a.growth = a.pulled
	a.blooms = a.growth
	a.punch = 0
	a.fourthSpeedUntil = a.punch
	a.attackSlowUntil = a.fourthSpeedUntil
	a.shellsUntil = a.attackSlowUntil
	a.crossUntil = a.shellsUntil
	a.turrets = 0
	a.duelistUntil = a.turrets
	a.hunger = a.duelistUntil
	a.awakenedUntil = a.hunger
	a.pact = a.awakenedUntil
}

spellHit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, n: f64, kind: f64, critical: f64 = 0, override: f64 = -1) -> f64 {
	extra, first, lost, slot: f64
	if blocked(w, a, b, t, c) {
		return 0
	}
	slot = override < 0 ? f64(i64(a.castSlot[int(c)]) % i64(4)) : override
	lost = hit(w, a, b, n, kind, t, slot, critical, c)
	if lost != 0 && slot < BASIC {
		first = (a.castDone[int(c)] == 0 ? 1.0 : 0.0)
		if first != 0 && a.hero == id_gadget {
			gainFDA(w, a, 5)
		}
		blessSpell(w, a, b, t, first)
		a.castDone[int(c)] = 1
		if a.eternal == id_vesh {
			extra = first != 0 && a.minor_mind_rot != 0 ? f64(0.02) * b.hp : 0
			burn(w, b, id_vesh, lost * (f64(0.07) + f64(0.0035) * 30) + extra, t, 3, TRUE_DAMAGE, infinity())
		}
	}
	return lost
}

strike :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, i: f64 = 0, factor: f64 = 1, extra: f64 = 0, kind: f64 = 0, critical: f64 = 0, ref: f64 = 0) -> f64 {
	damage, j, raw, s: f64
	s = a.castSlot[int(c)]
	j = ref != 0 ? ref : row(w, a, s, i)
	if j == 0 || b.hp == 0 || b.stasis != 0 {
		return 0
	}
	raw = amount(w, a, b, j) * factor + extra
	damage = spellHit(w, a, b, t, c, raw, kind != 0 ? kind : a.kind[int(j)], critical)
	if damage != 0 && a.procced[int(c)] == 0 {
		a.procced[int(c)] = 1
		spellEffects(w, a, b, t, s)
	}
	return damage
}

criticalHit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, i: f64 = 0, factor: f64 = 1) -> f64 {
	mult: f64
	mult = critSpell(w, a, t, a.castSlot[int(c)])
	return strike(w, a, b, t, c, i, factor * mult, 0, 0, (mult > 1 ? 1.0 : 0.0))
}

spellEffects :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, s: f64, waltz: f64 = 0) {
	slot: f64
	slot = f64(i64(s) % i64(4))
	if a.hero == id_grim_exe {
		pulsefire(w, a, b, t)
	}
	if a.aug == id_focal_lens && a.melee == 0 && slot == PRIMARY {
		b.lens = t + 4
		a.cd[PRIMARY] -= f64(0.1) * a.cooldown[int(s)]
	}
	if waltz != 0 {
		a.waltzUntil = t + f64(1.5)
	}
	if slot == ULTIMATE && a.minor_breach != 0 {
		b.breach = t + 4
	}
	if a.extra != 0 {
		hit(w, a, b, a.extra, MAGICAL, t)
	}
	if a.has_megacosm != 0 {
		burn(w, b, id_star, (f64(0.025) * b.maxHp + f64(0.06) * (b.maxHp - b.baseHealth)) * a.itemFactor, t, 3, MAGICAL)
	}
	if a.has_magnify != 0 {
		b.magnify = b.magnifyUntil > t ? min(5, b.magnify + 1) : 1
		b.magnifyUntil = t + f64(3.5)
	}
	procHit(w, a, b, t)
	triggerItems(w, a, b, t, slot)
	if a.aug == id_instant_reload && slot == ULTIMATE && b.hp == 0 && b.takedownAt == t {
		a.reloadUntil = t + 8
	}
}

line :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, reach: f64, speedValue: f64, radius: f64, tag: f64 = 0, first: f64 = 0) {
	j, step: f64
	if !(roll(w)) {
		return
	}
	step = speedValue * STEP
	j = schedule(w, a, c, id_projectile, t + STEP, ceil(reach / step), STEP)
	eventPoint(w, a, j, a.x, a.y)
	a.dx[int(j)] = faceX(w, a, b)
	a.dy[int(j)] = faceY(w, a, b)
	a.v1[int(j)] = reach
	a.v2[int(j)] = step
	a.v3[int(j)] = radius
	a.v4[int(j)] = (b.x - a.x) * a.dx[int(j)] + (b.y - a.y) * a.dy[int(j)]
	a.v5[int(j)] = (b.x - a.x) * a.dy[int(j)] - (b.y - a.y) * a.dx[int(j)]
	a.v6[int(j)] = tag
	a.v7[int(j)] = first
}

advance :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, i: f64) -> bool {
	acrossValue, before, closing, d, dx, dy, end, f, front, offset, start, step, touch, wall, x, y: f64
	step = a.v2[int(j)]
	start = (i - 1) * step
	front = min(a.v1[int(j)], start + step)
	x = a.ex[int(j)]
	y = a.ey[int(j)]
	dx = a.dx[int(j)]
	dy = a.dy[int(j)]
	before = a.v4[int(j)]
	acrossValue = a.v5[int(j)]
	a.v4[int(j)] = (b.x - x) * dx + (b.y - y) * dy
	a.v5[int(j)] = (b.x - x) * dy - (b.y - y) * dx
	touch = 0
	if living(w, b, t) {
		closing = step - (a.v4[int(j)] - before)
		offset = before - start
		if abs(closing) >= f64(1e-08) || abs(offset) <= f64(1e-08) {
			f = abs(closing) < f64(1e-08) ? 0 : offset / closing
			d = start + step * f
			touch = (d >= start - f64(1e-08) && d <= front + f64(1e-08) && abs(acrossValue + f * (a.v5[int(j)] - acrossValue)) <= a.v3[int(j)] + f64(1e-08) ? 1.0 : 0.0)
		}
	}
	end = a.v7[int(j)] != 0 && touch != 0 ? d : front
	wall = (wallCross(w, b, x + start * dx, y + start * dy, x + end * dx, y + end * dy, t) ? 1.0 : 0.0)
	if touch != 0 && !(wall != 0 &&
		wallCross(w, b, x + start * dx, y + start * dy, x + d * dx, y + d * dy, t)) {
		projectileContact(w, a, b, t, c, a.v6[int(j)])
		return false
	}
	return wall == 0
}
