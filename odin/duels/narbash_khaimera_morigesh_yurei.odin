package duels

narbashAura :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	anthem, n: f64
	anthem = (a.aug == id_war_anthem ? 1.0 : 0.0)
	if a.hp == 0 {
		if a.drums != 0 {
			releaseDrums(w, a, b, t)
		}
		if anthem != 0 {
			a.anthem = 0
		}
		return
	}
	if a.drumstick != 0 {
		if a.cd[ALTERNATE] <= t {
			a.drumstick = 0
		} else if dist(w, a.x, a.y, a.stickX, a.stickY) <= a.attackReach {
			a.drumstick = 0
			a.cd[ALTERNATE] = max(t, a.cd[ALTERNATE] - f64(0.35) * a.cooldown[ALTERNATE])
			a.mana = min(a.maxMana, a.mana + a.cost[ALTERNATE] / 2)
		}
	}
	if a.cond_nearby == 0 {
		a.mosh = (w.recovering == 0 && nearby(w, a, b, 1700) ? 1.0 : 0.0) * amount(w, a, a, a.passive)
	}
	if anthem != 0 {
		a.anthem = (a.song != 0 ? 3 + 2 * 5 : 0) + (a.marchUntil > t ? 5 + 9 * a.rank[PRIMARY] : 0)
	}
	if t != 0 {
		n = amount(w, a, a, a.song) + (a.marchUntil >= t ? a.marchRegen : 0)
		if n != 0 {
			heal(w, a, STEP * n * (anthem != 0 ? f64(0.5) : 1), t, 1)
		}
		if a.marchUntil <= t {
			a.marchUntil = 0
		}
	}
}

narbash :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j: f64
	if s == ALTERNATE {
		a.drumstick = 0
		if roll(w) {
			j = schedule(w, a, c, id_thunk, t + gap(w, a, b) / 3500)
			eventPoint(w, a, j, a.x, a.y)
		}
	} else if s == PRIMARY {
		a.marchRegen = spellAmount(w, a, a, s)
		a.marchUntil = t + 3 + f64(0.25) * (a.rank[int(s)] - 1)
	} else {
		a.drums = c
		a.drumStart = t
		a.drumHold = 0
		a.drumHits = a.drumHold
		a.beat = a.drumHits
		beginChannel(w, a, t + 3, -1)
	}
	return true
}

thunk :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, j: f64) {
	x, y: f64
	if !(living(w, b, t)) || blocked(w, a, b, t, c) {
		return
	}
	x = b.x
	y = b.y
	if applySkill(w, a, b, t, ALTERNATE) {
		immobilize(w, a, b, t)
		if displaceable(w, b, t) {
			displaceXY(w, b, a.ex[int(j)], a.ey[int(j)], -225)
		}
	}
	if spellHit(w, a, b, t, c, spellAmount(w, a, b, ALTERNATE), MAGICAL) != 0 {
		spellEffects(w, a, b, t, ALTERNATE)
	}
	if a.aug == id_thonk {
		a.drumstick = 1
		a.stickX = x
		a.stickY = y
	}
}

releaseDrums :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	a.drums = 0
	if b.ccUntil == a.drumHold && a.drumHold > t {
		b.ccUntil = max(t, a.drumPrevious)
	}
}

drumHit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, final: f64) {
	previous, raw: f64
	raw = spellAmount(w, a, b, ULTIMATE, final) / (final != 0 ? 1 : 10)
	if spellHit(w, a, b, t, c, raw, MAGICAL) == 0 {
		return
	}
	a.drumHits += 1
	if a.drumHits == 1 {
		spellEffects(w, a, b, t, ULTIMATE)
	}
	if a.aug == id_percussive_tear {
		b.tearStacks = b.tearUntil > t ? min(10, b.tearStacks + 1) : 1
		b.tearUntil = t + 3
	}
	if b.hp == 0 || b.immuneUntil > t {
		return
	}
	if final != 0 {
		if applySkill(w, a, b, t, ULTIMATE) {
			immobilize(w, a, b, t)
		}
	} else if a.drumHits < 5 {
		b.slow = f64(0.05) * a.drumHits
		b.slowUntil = t + 2
		b.slowDuration = 0
	} else if a.drumHits == 5 && t < a.drumStart + 3 {
		b.slowUntil = t
		previous = b.ccUntil
		if applyControl(w, a, b, t, 0, a.drumStart + 3 - t) {
			if b.ccUntil > previous {
				a.drumPrevious = previous
				a.drumHold = b.ccUntil
			}
			immobilize(w, a, b, t)
		}
	}
}

drumTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	c: f64
	if a.hp == 0 {
		releaseDrums(w, a, b, t)
		return
	}
	if t < a.drumStart + (a.beat + 1) * 3 / 10 {
		return
	}
	a.beat += 1
	c = a.drums
	if areaHit(w, a, b, t, 550) {
		drumHit(w, a, b, t, c, 0)
		if a.beat == 10 && b.hp != 0 {
			drumHit(w, a, b, t, c, 1)
		}
	}
	if a.beat == 10 {
		a.drums = 0
	}
}

gainRage :: proc "contextless" (w: ^World, a: ^Actor, t: f64, n: f64) {
	a.rage = min(100, a.rage + n)
	a.decayAt = t + f64(2.5)
}

khaimeraSlow :: proc "contextless" (w: ^World, b: ^Actor, t: f64, n: f64) {
	if b.immuneUntil <= t {
		b.slow = n
		b.slowDuration = 0
		b.slowUntil = t + f64(1.5)
	}
}

vulnerable :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> bool {
	return living(w, a, t) && a.airborne <= t
}

khaimera :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64, certain: f64 = 0) -> bool {
	bonus, n: f64
	if s == PRIMARY {
		a.unleashUntil = t + 3
		a.unleashLeft = 5 + floor(a.ap / 30)
		a.cd[PRIMARY] += 3
	} else if s == SECONDARY {
		cleanse(w, a, t)
		a.immuneUntil = t + f64(0.25)
		bonus = 4 * (a.rage * a.value[int(a.passive)] + a.buffRegen) * a.factor[int(row(w, a, s))]
		heal(w, a, spellAmount(w, a, a, s) + bonus, t)
	} else if s == ULTIMATE {
		unstoppable(w, a, t + f64(1.5))
		if rand(w) < (certain != 0 ? 1 : f64(0.8)) {
			a.cullTarget = (vulnerable(w, b, t) && gap(w, a, b) <= 550 && !(blocked(w, a, b, t, c)) ? 1.0 : 0.0)
			if a.cullTarget != 0 {
				if applySkill(w, a, b, t, s) {
					immobilize(w, a, b, t)
				}
				gainRage(w, a, t, 20)
			}
			a.cull = c
			a.cullStart = t
			a.cullHit = 0
		}
	} else if living(w, b, t) {
		moveTo(w, a, b.x, b.y)
		if !(blocked(w, a, b, t, c)) {
			n = spellHit(w, a, b, t, c, spellAmount(w, a, b, s) * (2 - fraction(w, b)), PHYSICAL)
			gainRage(w, a, t, 15)
			khaimeraSlow(w, b, t, f64(0.45))
			if n != 0 {
				spellEffects(w, a, b, t, s)
			}
		}
	}
	return true
}

khaimeraUpkeep :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	c, damage, portion, progress, slot: f64
	c = a.cull
	if c != 0 {
		if a.hp == 0 || a.stasis != 0 {
			a.cull = 0
		} else {
			for a.cullHit < 6 && t >= a.cullStart + (a.cullHit + 1) * f64(0.25) {
				a.cullHit += 1
				if a.cullTarget != 0 && vulnerable(w, b, t) && gap(w, a, b) <= 550 {
					portion = (spellAmount(w, a, b, ULTIMATE) - a.cullBonus) / 6
					damage = spellHit(w, a, b, t, c, portion + (a.cullHit == 6 ? a.cullBonus : 0), PHYSICAL)
					if damage != 0 && a.cullHit == 1 {
						spellEffects(w, a, b, t, ULTIMATE)
					}
					if a.cullHit == 6 {
						khaimeraSlow(w, b, t, f64(0.25))
					}
				}
			}
			if a.cullHit == 6 {
				a.cull = 0
			}
		}
	}
	if t == 0 || a.rage == 0 {
		return
	}
	heal(w, a, a.rage * a.value[int(a.passive)] * STEP, t)
	progress = f64(0.005) * a.rage * min(STEP, max(0, t - a.haltedUntil))
	for slot = 0; slot < 4; slot += 1 {
		if slot == PRIMARY && a.unleashUntil >= t {
			continue
		}
		if a.cd[int(slot)] > t {
			a.cd[int(slot)] = max(t, a.cd[int(slot)] - progress)
		}
	}
	if t > a.decayAt {
		a.rage = max(0, a.rage - 25 * min(STEP, t - a.decayAt))
	}
}

dagger :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if b.pestUntil > t {
		b.pestUntil = t + 3
	}
	if a.aug == id_spirit_shred {
		b.shredStacks = b.shredUntil > t ? min(5, b.shredStacks + 1) : 1
		b.shredUntil = t + 4
	}
}

morigeshHit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, raw: f64) -> f64 {
	n: f64
	n = spellHit(w, a, b, t, c, raw, MAGICAL)
	if n != 0 {
		if b.hp != 0 {
			if b.pestUntil <= t {
				b.pestStacks = 0
				b.pestNext = t + f64(0.5)
			}
			b.pestStacks = min(4, b.pestStacks + 1)
			b.pestUntil = t + 3
		}
		spellEffects(w, a, b, t, a.castSlot[int(c)])
	}
	return n
}

contactSwarm :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	raw: f64
	if a.crossed == 0 && vulnerable(w, b, t) && gap(w, a, b) <= 100 {
		a.crossed = 1
		raw = spellAmount(w, a, b, SECONDARY)
		if morigeshHit(w, a, b, t, a.swarmID, raw) != 0 {
			if a.swarmUntil != 0 {
				a.swarmUntil = t + f64(3.5)
			}
			heal(w, a, f64(0.3) * raw, t)
		}
	}
}

moveSwarm :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, pace: f64) {
	speedValue: f64
	speedValue = pace * (1 + f64(0.5) * (a.swarmUntil - t) / f64(3.5))
	if a.crossed == 0 {
		travel(w, a, b, speedValue)
	} else if gap(w, a, b) < f64(0.6) * a.attackReach {
		travel(w, a, b, -speedValue * f64(0.45))
	}
	contactSwarm(w, a, b, t)
}

morigesh :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	stacks: f64
	if s == ULTIMATE {
		a.doll = 0
		beginChannel(w, a, t + 1, -1)
		a.curseAt = t + 1
		a.curseID = c
	} else if s == SECONDARY {
		a.swarmUntil = t + f64(3.5)
		a.swarmReduction = spellAmount(w, a, a, s, 1) / 100
		a.swarmID = c
		a.crossed = 0
		contactSwarm(w, a, b, t)
	} else if s == ALTERNATE {
		if living(w, b, t) {
			stacks = b.pestUntil > t ? b.pestStacks : 0
			if morigeshHit(w, a, b, t, c, spellAmount(w, a, b, s)) != 0 {
				a.doll = (b.hp > 0 ? 1.0 : 0.0)
				heal(w, a, spellAmount(w, a, a, s, 1) * (1 + f64(0.15) * stacks), t)
				if b.hp == 0 && b.takedownAt == t {
					a.mana = min(a.maxMana, a.mana + f64(0.65) * a.cost[int(s)])
					a.cd[ALTERNATE] -= a.cooldown[int(s)] * f64(0.5)
				}
			}
		}
	} else if roll(w) && living(w, b, t) {
		if morigeshHit(w, a, b, t, c, spellAmount(w, a, b, s)) != 0 && b.immuneUntil <= t {
			b.slow = f64(0.5)
			b.slowUntil = t + 3
			b.slowDuration = 3
		}
	}
	return true
}

morigeshTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	dealt: f64
	if a.pestUntil != 0 {
		for a.hp != 0 && a.pestNext <= t && a.pestNext <= a.pestUntil {
			hit(w, b, a, a.pestStacks * amount(w, b, a, b.passive), MAGICAL, a.pestNext)
			a.pestNext += f64(0.5)
		}
		if t >= a.pestUntil {
			a.pestUntil = 0
		}
	}
	if a.swarmUntil != 0 {
		if t >= a.swarmUntil {
			a.swarmUntil = 0
		} else if a.hp != 0 && a.stasis == 0 {
			contactSwarm(w, a, b, t)
		}
	}
	if a.curseAt != 0 {
		if a.hp == 0 || a.stasis != 0 || a.ccUntil > t || a.silenceUntil > t {
			a.curseAt = 0
		} else if t >= a.curseAt {
			dealt = morigeshHit(w, a, b, t, a.curseID, spellAmount(w, a, b, ULTIMATE))
			if a.aug == id_ritual_of_death {
				heal(w, a, dealt * (f64(0.6) + f64(0.1) * a.rank[ULTIMATE]), t)
			}
			a.curseAt = 0
		}
	}
}

tearSpirit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	a.soulRip = 0
	a.spiritHp = f64(0.08) * b.maxHp
	a.yureiUntil = t + 4
}

shareSpirit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, n: f64) {
	lost, transferValue: f64
	if a.yureiUntil <= t || b.hp == 0 {
		return
	}
	lost = min(n, a.spiritHp)
	a.spiritHp -= lost
	transferValue = healthLoss(w, b, lost)
	a.damage += transferValue
	if transferValue != 0 {
		contribution(w, a, b, t)
	}
	if a.spiritHp <= 0 {
		a.yureiUntil = 0
		if a.aug == id_ephemeral_surge {
			a.mana = min(a.maxMana, a.mana + f64(0.03) * a.maxMana)
			a.surgeUntil = t + f64(2.5)
		}
	}
}

severanceReset :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if a.cd[SECONDARY] > t {
		a.resets += 1
	}
	a.cd[SECONDARY] = t
}

spiritStrike :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, i: f64, n: f64 = 1, portion: f64 = 1) {
	damage, dealt, h, k, s: f64
	dealt = 0
	s = a.castSlot[int(c)]
	k = row(w, a, s, i)
	for h = 0; h < n; h += 1 {
		if b.hp == 0 {
			break
		}
		damage = spellHit(w, a, b, t, c, amount(w, a, b, k) * portion, a.kind[int(k)])
		if damage != 0 {
			shareSpirit(w, a, b, t, damage)
		}
		dealt += damage
	}
	if dealt != 0 && a.procced[int(c)] == 0 {
		a.procced[int(c)] = 1
		spellEffects(w, a, b, t, s)
	}
}

yureiClose :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64) -> bool {
	return vulnerable(w, b, t) && gap(w, a, b) <= 550 && !(blocked(w, a, b, t, c))
}

yurei :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	hits, i: f64
	a.hallowed = 2
	if s == ALTERNATE {
		hits = 0
		for i = 0; i < 3; i += 1 {
			if roll(w) {
				hits += 1
			}
		}
		if hits != 0 && vulnerable(w, b, t) && !(blocked(w, a, b, t, c)) {
			spiritStrike(w, a, b, t, c, 0, hits)
			a.soulRip = t + 4
		}
	} else if s == SECONDARY {
		if roll(w) && vulnerable(w, b, t) && !(blocked(w, a, b, t, c)) {
			spiritStrike(w, a, b, t, c, 0)
			if a.soulRip > t {
				tearSpirit(w, a, b, t)
				severanceReset(w, a, t)
			}
		}
		moveTo(w, a, b.x, b.y)
	} else if s == PRIMARY {
		if yureiClose(w, a, b, t, c) {
			spiritStrike(w, a, b, t, c, 0)
			a.soulRip = t + 4
			heal(w, a, spellAmount(w, a, a, s, 1) * (1 + f64(0.5) * (1 - fraction(w, a))), t)
		}
	} else {
		beginChannel(w, a, t + f64(1.5), -1)
		a.soulstormUntil = t + f64(1.5)
		a.stormLast = t
		a.stormID = c
		a.soulstormReduction = a.aug == id_soul_weaver ? f64(0.2) + f64(0.05) * (yureiClose(w, a, b, t, c) ? 1.0 : 0.0) : 0
	}
	return true
}

soulstormTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	c, close, portion: f64
	c = a.stormID
	portion = (min(a.soulstormUntil, t) - a.stormLast) / f64(1.5)
	a.stormLast = t
	close = (yureiClose(w, a, b, t, c) ? 1.0 : 0.0)
	if close != 0 {
		spiritStrike(w, a, b, t, c, 0, 1, portion)
		if a.soulstormUntil == 0 {
			return
		}
		a.soulRip = t + 4
	}
	if t < a.soulstormUntil {
		return
	}
	severanceReset(w, a, t)
	if close != 0 && b.hp != 0 {
		if displaceable(w, b, t) {
			b.x = a.x
			b.y = a.y
		}
		tearSpirit(w, a, b, t)
		spiritStrike(w, a, b, t, c, 1)
	}
	a.soulstormUntil = 0
}

customEvent :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, s: f64, i: f64, tag: f64) -> bool {
	if tag == id_atomiser {
		if living(w, b, t) {
			line(w, a, b, t, c, 3900, 3900, 100, id_atomiser, 1)
		}
		return true
	}
	if tag == id_thunk {
		thunk(w, a, b, t, c, j)
	} else {
		w.fault = id_unknown_event
	}
	return true
}
