package duels

timedEffects :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	dps, i, n, regen: f64
	regen = a.buffRegen
	if a.buffUntil != 0 && a.buffUntil <= t {
		if a.buffReset != 0 {
			resetSkills(w, a, t)
			a.mana += f64(0.2) * (a.maxMana - a.mana)
		}
		clearBuff(w, a)
		a.buffUntil = 0
	}
	if a.debuffUntil != 0 && a.debuffUntil <= t {
		clearDebuff(w, a)
	}
	if a.shields != 0 {
		expireShields(w, a, t)
	}
	if a.burns != 0 {
		for i = 0; i < a.burns; i += 1 {
			if t <= a.burnUntil[int(i)] && hit(w, b, a, a.burnRate[int(i)] * STEP, a.burnType[int(i)], t) != 0 {
				blessDot(w, b, a, t)
			}
		}
		n = 0
		for i = 0; i < a.burns; i += 1 {
			if a.burnUntil[int(i)] > t {
				if i != n {
					copyBurn(w, a, n, i)
				}
				n += 1
			}
		}
		a.burns = n
	}
	if a.blazeUntil != 0 && a.blazeUntil >= t {
		dps = 66 * (a.hp < a.maxHp * f64(0.25) ? f64(1.5) : 1)
		hit(w, b, a, dps * STEP, TRUE_DAMAGE, t)
	}
	if a.rampageUntil != 0 && a.rampageUntil >= t {
		heal(w, a, a.maxHp * f64(0.03) * STEP / 4, t)
	}
	if a.repairUntil != 0 && a.repairUntil >= t {
		heal(w, a, a.maxHp * f64(0.035) * STEP / 4, t)
	}
	thresholdCleanse(w, a, t)
	if t > 0 {
		heal(w, a, (a.regen + blessRegen(w, a, b) + regen) * STEP, t)
	}
	if a.aions != 0 {
		n = 0
		for i = 0; i < a.aions; i += 1 {
			if a.aionTime[int(i)] > t {
				a.aionTime[int(n)] = a.aionTime[int(i)]
				n += 1
			}
		}
		a.aions = n
	}
	a.mana = min(a.maxMana, a.mana + (a.manaRegen + max(0, a.aions - a.cond_aionCasts)) * STEP)
	potion(w, a, t)
	blessTick(w, a, b, t)
	crestTick(w, a, b, t)
}

upkeep :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	count, i: f64
	rotationTick(w, a, b, t)
	if a.pact != 0 {
		updatePact(w, a, t)
	}
	itemTick(w, a, b, t)
	if a.explosionAt != 0 && t >= a.explosionAt {
		dissonance(w, a, b, t)
	}
	if a.heat != 0 && a.decayAt <= t {
		a.heat = max(0, a.heat - STEP * 30)
	}
	timedEffects(w, a, b, t)
	if a.blooms != 0 {
		growth(w, a, b, a.bloomAt, newCast(w, a, ALTERNATE), a.bloomX, a.bloomY)
		a.blooms = 0
	}
	timeline(w, a, b, t)
	heroTick(w, a, b, t, STEP)
	if a.freeHeresies != 0 && a.hp != 0 && a.stasis == 0 {
		count = a.freeHeresies
		a.freeHeresies = 0
		for i = 0; i < count; i += 1 {
			if a.hp != 0 {
				heresy(w, a, b, t, newCast(w, a, ULTIMATE))
			}
		}
	}
	if b.traps != 0 {
		checkTraps(w, b, a, t)
	}
	if a.pendingHits != 0 {
		pendingHits(w, b, a, t)
	}
	if a.hero == id_khaimera {
		khaimeraUpkeep(w, a, b, t)
	}
	if a.curseAt != 0 || a.swarmUntil != 0 || a.pestUntil != 0 {
		morigeshTick(w, a, b, t)
	}
	if a.fluxUntil != 0 || a.catalysts != 0 || a.lance != 0 {
		phaseUpkeep(w, a, b, t)
	}
	if a.drums != 0 {
		drumTick(w, a, b, t)
	}
	if a.frost != 0 || a.iceEvents != 0 || a.ring != 0 {
		auroraTick(w, a, b, t)
	}
	if a.hero == id_howitzer {
		howitzerUpkeep(w, a, b, t)
	}
	if a.grenade != 0 {
		grenadeTick(w, a, b, t)
	}
	if a.soulstormUntil != 0 {
		if a.hp == 0 || a.stasis != 0 || a.ccUntil > t || a.silenceUntil > t {
			a.soulstormUntil = 0
		} else {
			soulstormTick(w, a, b, t)
		}
	}
}

readyAt :: proc "contextless" (w: ^World, a: ^Actor) {
	a.next = STEP * floor(rand(w) * 4)
	a.castReady = STEP * floor(rand(w) * 5)
	a.takedownAt = -1
	if a.aug == id_natural_infusion {
		a.infusionUntil = 6
	}
}

regroup :: proc "contextless" (w: ^World, a: ^Actor, x: f64, t: f64) {
	i: f64
	a.x = x
	a.y = 0
	a.next = max(a.next, t)
	a.castReady = max(a.castReady, t)
	a.trail = 0
	for i = 0; i < a.clones; i += 1 {
		a.cloneX[int(i)] = x
		a.cloneY[int(i)] = 0
	}
}

opening :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if w.recovering != 0 {
		a.x = 0
		a.y = a.side != 0 ? 10000 : -10000
	}
	if w.reengage != 0 && a.itemCombat != 0 && a.combatEnd <= t {
		a.itemCombat = 0
	}
	if a.revivalAt != 0 {
		supportReturn(w, a, t)
	}
	if a.reviveAt != 0 {
		rebirth(w, a, t)
	}
}

startTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	opening(w, a, t)
	opening(w, b, t)
	if a.hero == id_narbash {
		narbashAura(w, a, b, t)
	}
	if b.hero == id_narbash {
		narbashAura(w, b, a, t)
	}
	if a.hp > 0 {
		upkeep(w, a, b, t)
	}
	if b.hp > 0 {
		upkeep(w, b, a, t)
	}
}

// Match the skirmish loop in fight.js. Cast events, damage over time,
// regeneration and cooldowns keep running between exchanges. Only action
// selection and its initiative roll stop. At 30s reuse the same actors.
duel :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor) {
	ours, sep, t, theirs, tick: f64
	if w.first != 0 {
		readyAt(w, b)
		readyAt(w, a)
	} else {
		readyAt(w, a)
		readyAt(w, b)
	}
	sep = 300 + 1200 * rand(w)
	a.x = -sep / 2
	b.x = sep / 2
	for tick = 0; tick < w.limit; tick += 1 {
		if w.fault != 0 { return }
		t = tick * STEP
		w.now = t
		w.recovering = (w.reengage != 0 && t >= 20 && t < 30 ? 1.0 : 0.0)
		if w.reengage != 0 && t == 30 {
			sep = 300 + 1200 * rand(w)
			regroup(w, a, -sep / 2, t)
			regroup(w, b, sep / 2, t)
			w.end = 50
		}
		if w.first != 0 {
			startTick(w, b, a, t)
		} else {
			startTick(w, a, b, t)
		}
		if w.recovering == 0 {
			if rand(w) < f64(0.5) {
				w.first = 1 - w.first
			}
			if w.first != 0 {
				act(w, b, a, t)
				act(w, a, b, t)
			} else {
				act(w, a, b, t)
				act(w, b, a, t)
			}
		}
		if a.hp > 0 {
			trackControl(w, a, t)
		}
		if b.hp > 0 {
			trackControl(w, b, t)
		}
		w.ticks = tick + 1
		if a.hp <= 0 && a.reviveAt == 0 && a.revivalAt == 0 || b.hp <= 0 && b.reviveAt == 0 &&
			b.revivalAt == 0 {
			break
		}
	}
	w.score = f64(0.5) + f64(0.5) * ((a.hp > 0 ? 1.0 : 0.0) - (b.hp > 0 ? 1.0 : 0.0))
	if w.reengage == 0 && w.score == f64(0.5) {
		// The local single exchange breaks ties by remaining health fraction.
		ours = a.hp / a.maxHp
		theirs = b.hp / b.maxHp
		if ours != theirs {
			w.score = ours > theirs ? 1 : 0
		}
	}
	w.eliminated = (a.hp <= 0 || b.hp <= 0 ? 1.0 : 0.0)
}
