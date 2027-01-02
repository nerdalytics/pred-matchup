package duels

decay :: proc "contextless" (w: ^World, a: ^Actor, t: f64, amountValue: f64, duration: f64) {
	a.supportUntil = t + duration
	a.supportAmount = amountValue
	a.supportDuration = duration
}

supportMove :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	pace: f64
	pace = a.supportUntil > t ? 1 + a.supportAmount * (a.supportUntil - t) / a.supportDuration : 1
	if a.channelUntil > t {
		if a.abductChargeUntil == a.channelUntil {
			return pace * f64(0.75)
		}
		if a.beguileUntil == a.channelUntil {
			return pace * f64(0.7)
		}
	}
	return pace
}

supportFence :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	d: f64
	if a.fenceUntil > t {
		d = dist(w, a.x, a.y, a.fenceX, a.fenceY)
		if d > a.fenceRadius {
			displaceXY(w, a, a.fenceX, a.fenceY, d - a.fenceRadius)
		}
	}
}

supportDamage :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, slot: f64) {
	bonus, i, n: f64
	if a.hero == id_muriel && slot != BASIC {
		b.nullifiedUntil = t + 4
	}
	if a.hero != id_zinx {
		return
	}
	if slot == BASIC && b.hp != 0 {
		bonus = a.aug == id_terminal_treatment ? f64(0.25) * (1 - fraction(w, b)) : 0
		burn(w, b, id_refibrillator, amount(w, a, b, a.basicRow[1]) * (1 + bonus), t, 3, MAGICAL, infinity())
	}
	if a.triageReady > t || a.triageUntil > t {
		return
	}
	n = 0
	for i = 0; i < a.triage; i += 1 {
		if a.triageTime[int(i)] > t {
			a.triageTime[int(n)] = a.triageTime[int(i)]
			n += 1
		}
	}
	a.triageTime[int(n)] = t + 5
	a.triage = n + 1
	if a.triage == 5 {
		a.triage = 0
		a.attackSlowUntil = t
		a.triageUntil = t + 5
		a.triageReady = t + f64(4.5)
		decay(w, a, t, f64(0.25), 5)
	}
}

supportRevive :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) -> bool {
	if a.revivalAt != 0 {
		return true
	}
	if a.revivalUntil <= t {
		return false
	}
	a.revivalAt = t + f64(2.5)
	cancelCasts(w, a, b, t)
	a.burns = 0
	a.shields = a.burns
	return true
}

supportReturn :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if a.revivalAt == 0 || t < a.revivalAt {
		return
	}
	a.hp = min(a.maxHp, a.revivalHealth)
	a.mana = min(a.maxMana, a.revivalMana)
	a.revivalUntil = 0
	a.revivalAt = a.revivalUntil
}

checkGrip :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if a.gripUntil <= t || a.hp == 0 || b.hp == 0 || a.ccUntil > t || a.silenceUntil > t ||
		gap(w, a, b) > 1600 || b.hidden > t {
		b.gripUntil = min(a.gripUntil, t)
		a.gripUntil = b.gripUntil
		if b.gripDebuff != 0 {
			b.gripDebuff = 0
			if b.crestGroundUntil == 0 {
				b.ground = 0
			}
			if b.slowUntil == a.gripEnd {
				b.slowUntil = 0
			}
		}
	}
}

rotationTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	k: f64
	if b.hero == id_wraith {
		k = f64(i64(a.trail) % i64(17))
		a.trailTime[int(k)] = t
		a.trailX[int(k)] = a.x
		a.trailY[int(k)] = a.y
		a.trail += 1
	}
	if a.gripUntil != 0 {
		if a.grip > 0 {
			checkGrip(w, a, b, t)
		} else {
			checkGrip(w, b, a, t)
		}
	}
}

stack :: proc "contextless" (w: ^World, a: ^Actor, t: f64, count: f64 = 1) -> f64 {
	n: f64
	n = min(8, (a.relentlessUntil > t ? a.relentless : 0) + count)
	a.relentless = n
	a.relentlessUntil = t + 3
	return n
}

relentless :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	n: f64
	n = stack(w, a, t, a.quiverUntil > t && a.followCount == 1 ? 2 : 1)
	hit(w, a, b, n * amount(w, a, b, a.passive) * (a.volleyUntil > t ? f64(0.3) : 1), PHYSICAL, t)
}

haste :: proc "contextless" (w: ^World, a: ^Actor, t: f64, n: f64, seconds: f64) {
	a.haste = n
	a.hasteUntil = t + seconds
}

awaken :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if a.awakenedUntil > t {
		return
	}
	a.pact = 1
	a.hunger = 100
	a.awakenedUntil = t + 10
}

updatePact :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	elapsed: f64
	if a.pact == 0 {
		return
	}
	if a.awakenedUntil != 0 {
		if a.awakenedUntil <= t {
			a.hunger = 0
			a.awakenedUntil = a.hunger
			a.pact = a.awakenedUntil
		}
		return
	}
	for a.pactNext <= t && a.pactNext <= a.pactLast + f64(1.5) {
		a.hunger += 1
		if a.hunger >= 100 {
			awaken(w, a, a.pactNext)
			if a.awakenedUntil <= t {
				a.hunger = 0
				a.awakenedUntil = a.hunger
				a.pact = a.awakenedUntil
			}
			return
		}
		a.pactNext += f64(0.5)
	}
	elapsed = t - max(a.pactUpdate, a.pactLast + 3)
	if elapsed > 0 {
		a.hunger -= 3 * elapsed
		if a.hunger <= 0 {
			a.hunger = 0
			a.pact = a.hunger
		}
	}
	a.pactUpdate = t
}

pactHit :: proc "contextless" (w: ^World, a: ^Actor, t: f64, slot: f64, killed: f64 = 0) {
	if a.hp == 0 {
		return
	}
	updatePact(w, a, t)
	if a.awakenedUntil > t {
		return
	}
	if slot == ALTERNATE && killed != 0 {
		awaken(w, a, t)
		return
	}
	if a.pact == 0 || t > a.pactLast + f64(1.5) {
		a.pactNext = t + f64(0.5)
	}
	a.pact = 1
	a.pactUpdate = t
	a.pactLast = a.pactUpdate
	a.hunger += (slot == 6 || slot == PRIMARY) ? f64(0.5) : ((slot == SECONDARY || slot == BASIC) ? 5 : (slot == ALTERNATE ? 15 : (slot == ULTIMATE ? f64(2.5) : 0)))
	if a.hunger >= 100 {
		awaken(w, a, t)
	}
}

souls :: proc "contextless" (w: ^World, a: ^Actor) -> f64 {
	return a.reaperSouls + a.cond_souls
}

gainSoul :: proc "contextless" (w: ^World, a: ^Actor) {
	count, health: f64
	count = souls(w, a)
	if a.hp == 0 || count >= 9999 {
		return
	}
	a.reaperSouls += 1
	health = 2 + (count == 39 ? 40 : (count == 79 ? 80 : (count == 119 ? 180 : (count == 159 ? 350 : 0))))
	a.maxHp += health
	a.hp += health
	if count == 39 {
		a.vamp += 5
	}
}
