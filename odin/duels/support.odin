package duels

supportMagic :: proc "contextless" (w: ^World, a: ^Actor) -> f64 {
	return a.ap * (1 + a.linkPower) + a.itemMagic + a.obeliskPower + blessPower(w, a, MAGICAL)
}

modifiedLock :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, d: f64, k: f64 = 0) {
	if b.hp != 0 && !(blocked(w, a, b, t, c)) {
		control(w, a, b, t, k, d)
	}
}

zinx :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	j, x, y: f64
	if s == PRIMARY {
		return false
	}
	if s == ALTERNATE {
		if a.aug == id_heal_matrix {
			spendCharge(w, a, t, ALTERNATE)
		}
	} else if s == SECONDARY {
		if roll(w) {
			x = b.x
			y = b.y
			if living(w, b, t) && strike(w, a, b, t, c) != 0 {
				slow(w, b, t, f64(0.4), f64(1.25))
			}
			j = repeat(w, a, c, id_radiation, t, 1, f64(0.75))
			eventPoint(w, a, j, x, y)
		}
	} else {
		a.revivalUntil = t + 4
		a.revivalHealth = a.field_Resurrection != 0 ? amount(w, a, a, a.field_Resurrection) : 100 + 400 * a.rank[int(s)] + f64(2.35) * supportMagic(w, a)
		a.revivalMana = spellAmount(w, a, a, s)
		decay(w, a, t, f64(0.45), 4)
	}
	return true
}

supportContact :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, tag: f64) {
	canMove, d: f64
	if tag == id_atomiser {
		skylarImpact(w, a, b, t, c, 0)
		return
	}
	if tag != id_abduct {
		w.fault = id_unhandled_projectile
	}
	a.abductUntil = t
	if blocked(w, a, b, t, c) {
		return
	}
	canMove = (displaceable(w, b, t) ? 1.0 : 0.0)
	slow(w, b, t, f64(0.9), f64(1.25))
	strike(w, a, b, t, c)
	d = gap(w, a, b)
	if b.hp != 0 && d != 0 && canMove != 0 {
		interrupt(w, b, a, t)
		b.highJumpUntil = t
		b.hoverUntil = b.highJumpUntil
		b.airborne = b.hoverUntil
		displace(w, b, a, d)
		immobilize(w, a, b, t)
	}
}

contagionPulse :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, end: f64, friend: f64, foe: f64) {
	if friend != 0 && a.hp != 0 && a.contagionUntil == end {
		heal(w, a, spellAmount(w, a, a, PRIMARY, 1), t, 1)
	}
	if foe != 0 && b.hp != 0 && b.infectedUntil == end {
		strike(w, a, b, t, c, 0, 1, 0, 0, 0, row(w, a, PRIMARY))
	}
}

contagion :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, globalReach: f64) {
	foe, friend, j: f64
	if globalReach != 0 {
		speed(w, a, t, (a.aug == id_nightstalker ? 200 : spellValue(w, a, ULTIMATE)) / 100, 4)
	}
	friend = (living(w, a, t) ? 1.0 : 0.0)
	foe = ((globalReach != 0 ? (b.hp != 0 && b.stasis == 0 ? 1.0 : 0.0) : (areaHit(w, a, b, t, 700) ? 1.0 : 0.0)) != 0 && !(blocked(w, a, b, t, c)) ? 1.0 : 0.0)
	if friend != 0 {
		a.contagionUntil = t + 3
	}
	if foe != 0 {
		b.infectedUntil = t + 3
	}
	contagionPulse(w, a, b, t, c, t + 3, friend, foe)
	j = repeat(w, a, c, id_infection, t, 6, f64(0.5))
	a.v1[int(j)] = t + 3
	a.v2[int(j)] = friend
	a.v3[int(j)] = foe
}

mourn :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	delay, j, reach: f64
	if s == PRIMARY {
		contagion(w, a, b, t, c, 0)
	} else if s == ULTIMATE {
		repeat(w, a, c, id_eclipse, t, 1, f64(1.08), 1)
	} else if s == ALTERNATE {
		delay = abductCharge(w, gap(w, a, b))
		reach = 875 + delay * 875
		a.abductChargeUntil = t + delay
		a.abductUntil = t + delay + ceil(8 * reach / 5200) / 8
		if delay != 0 {
			j = repeat(w, a, c, id_abduct, t, 1, delay, 1)
			a.v1[int(j)] = reach
		} else {
			line(w, a, b, t, c, reach, 5200, 60, id_abduct, 1)
		}
	} else if gap(w, a, b) <= 250 {
		if living(w, b, t) {
			strike(w, a, b, t, c)
			lock(w, a, b, t, c, s)
		}
	} else {
		a.beguileUntil = t + f64(1.5)
		repeat(w, a, c, id_beguile, t, 1, f64(1.5), 1)
	}
	return true
}

sentinel :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	a.sentinelUntil = t + 4
	a.sentinel = f64(0.1) + f64(0.004) * 18
}

groundPulse :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, x: f64, y: f64, end: f64, i: f64) {
	if living(w, a, t) && dist(w, a.x, a.y, x, y) <= 550 {
		if i != 0 {
			heal(w, a, spellAmount(w, a, a, PRIMARY, 1) / 12, t, 1)
		}
		sentinel(w, a, t)
		a.consecratedUntil = min(end, t + f64(0.5))
		a.consecrated = spellValue(w, a, PRIMARY, 2) / 100
	}
	if living(w, b, t) && dist(w, b.x, b.y, x, y) <= 550 && !(blocked(w, a, b, t, c)) {
		if i != 0 {
			strike(w, a, b, t, c, 0, f64(1) / 12)
		}
		b.desecratedUntil = min(end, t + f64(0.5))
		b.desecrated = spellValue(w, a, PRIMARY, 3) / 100
	}
}

serenity :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, charged: f64) {
	duration, lost, r: f64
	if roll(w) && living(w, b, t) && strike(w, a, b, t, c, 0, charged != 0 ? f64(1.4) : 1) != 0 {
		r = a.rank[ALTERNATE]
		duration = f64(1.15) + f64(0.05) * r
		if charged == 0 {
			slow(w, b, t, f64(0.35), duration)
		} else {
			modifiedLock(w, a, b, t, c, duration)
			if a.aug == id_essence_nullifier {
				lost = min(b.mana, 10 + f64(0.015) * (r + 1) * b.mana)
				b.mana -= lost
				spellHit(w, a, b, t, c, lost, TRUE_DAMAGE)
			}
		}
	}
}

muriel :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	i, j, x, y: f64
	if s == PRIMARY {
		x = b.x
		y = b.y
		groundPulse(w, a, b, t, c, x, y, t + 6, 0)
		j = repeat(w, a, c, id_ground, t, 12, f64(0.5))
		eventPoint(w, a, j, x, y)
		a.v1[int(j)] = t + 6
	} else if s == SECONDARY {
		protect(w, a, spellAmount(w, a, a, s), t + 4, t)
		sentinel(w, a, t)
		decay(w, a, t, f64(0.125) + a.rank[int(s)] * f64(0.025), 4)
		if a.aug == id_circuit_reset {
			for i = 0; i < 4; i += 1 {
				refundSlot(w, a, t, i, 0, f64(1.5))
			}
		}
	} else if s == ALTERNATE {
		if gap(w, a, b) > 500 {
			repeat(w, a, c, id_serenity, t, 1, f64(1.1), 1)
		} else {
			serenity(w, a, b, t, c, 0)
		}
	}
	return true
}

maco :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64, gem: f64) -> bool {
	distance, extra, j: f64
	if s == PRIMARY {
		if gem != 0 {
			if living(w, a, t) {
				heal(w, a, spellAmount(w, a, a, s), t, 1)
				speed(w, a, t, spellValue(w, a, s, 2) / 100, f64(2.5))
			}
		} else if roll(w) && living(w, b, t) {
			strike(w, a, b, t, c, 1)
		}
	} else if s == SECONDARY {
		if roll(w) {
			travel(w, a, b, gap(w, a, b))
			if living(w, b, t) && !(blocked(w, a, b, t, c)) {
				strike(w, a, b, t, c, 1)
				slow(w, b, t, spellValue(w, a, s, 2) / 100, f64(1.5))
				extra = a.field_Extra_shield_per_hero
				protect(w, a, spellAmount(w, a, a, s) + amount(w, a, a, extra), t + f64(3.5), t)
				if extra != 0 {
					a.cd[SECONDARY] = max(t, a.cd[SECONDARY] - f64(1.5))
				}
			}
		}
	} else if s == ALTERNATE {
		if roll(w) && living(w, b, t) {
			distance = min(1, gap(w, a, b) / 2000)
			strike(w, a, b, t, c, 0, a.aug == id_longshot ? 1 + distance : 1)
			modifiedLock(w, a, b, t, c, f64(0.35) + (f64(0.7) + a.rank[int(s)] * f64(0.05)) * distance)
		}
	} else {
		j = repeat(w, a, c, id_maco, t, 1, 1, 1)
		eventPoint(w, a, j, b.x, b.y)
	}
	return true
}

dekker :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64) -> bool {
	centered, damage: f64
	if s == PRIMARY {
		if roll(w) && living(w, b, t) && strike(w, a, b, t, c) != 0 {
			slow(w, b, t, f64(0.325) + f64(0.025) * a.rank[int(s)], 1)
			if a.aug == id_photon_efficiency {
				a.cd[PRIMARY] -= a.cooldown[int(s)] * f64(0.15)
			}
		}
	} else if s == ALTERNATE {
		if roll(w) && living(w, b, t) {
			damage = strike(w, a, b, t, c)
			lock(w, a, b, t, c, s)
			if damage != 0 && a.aug == id_nothin_but_net {
				a.stasisPower += 2
				a.heroMagic += 2
			}
		}
	} else if s == SECONDARY {
		if living(w, b, t) && !(blocked(w, a, b, t, c)) {
			b.fenceX = b.x
			b.fenceY = b.y
			b.fenceRadius = 450
			b.fenceUntil = t + spellValue(w, a, s)
		}
	} else {
		// In a duel Ion Strike is centered on the opponent. Its shield
		// can cover Dekker even if the damage roll misses.
		if a.aug == id_polarity_strike && living(w, a, t) && gap(w, a, b) <= 485 {
			for i in 0..<4 {
				j := int(row(w, a, s, f64(i)))
				if a.kind[j] == SHIELD {
					protect(w, a, amount(w, a, a, f64(j)), t + f64(3.5), t)
					break
				}
			}
		}
		if !roll(w) || !living(w, b, t) || blocked(w, a, b, t, c) { return true }
		centered = (immobilized(w, b, t) ? 1.0 : 0.0)
		strike(w, a, b, t, c)
		if centered != 0 {
			lock(w, a, b, t, c, s)
		} else {
			slow(w, b, t, f64(0.5), f64(1.5))
		}
	}
	return true
}

supportEvent :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, s: f64, i: f64, tag: f64) -> bool {
	k: f64
	if tag == id_radiation {
		if inZone(w, a, b, t, j, 280) && strike(w, a, b, t, c, 1) != 0 {
			slow(w, b, t, f64(0.4), f64(1.25))
		}
	} else if tag == id_abduct {
		line(w, a, b, t, c, a.v1[int(j)], 5200, 60, id_abduct, 1)
	} else if tag == id_infection {
		contagionPulse(w, a, b, t, c, a.v1[int(j)], a.v2[int(j)], a.v3[int(j)])
	} else if tag == id_eclipse {
		contagion(w, a, b, t, c, 1)
	} else if tag == id_beguile {
		if areaHit(w, a, b, t, 800) {
			strike(w, a, b, t, c)
			modifiedLock(w, a, b, t, c, f64(1.5), id_mesmerize)
		}
	} else if tag == id_ground {
		groundPulse(w, a, b, t, c, a.ex[int(j)], a.ey[int(j)], a.v1[int(j)], i)
	} else if tag == id_serenity {
		serenity(w, a, b, t, c, 1)
	} else if tag == id_maco {
		if roll(w) {
			if inZone(w, a, b, t, j, 400) {
				strike(w, a, b, t, c, 0, 0, 30 + 40 * a.rank[int(s)] + f64(0.35) * supportMagic(w, a), MAGICAL)
				strike(w, a, b, t, c)
				modifiedLock(w, a, b, t, c, f64(1.5))
			}
			if a.field_Field_heal_per_0_25s != 0 {
				k = repeat(w, a, c, id_shatterbloom, t, 20, f64(0.25))
				eventPoint(w, a, k, a.ex[int(j)], a.ey[int(j)])
			}
		}
	} else if tag == id_shatterbloom {
		if inZone(w, a, a, t, j, 400) {
			heal(w, a, amount(w, a, a, a.field_Field_heal_per_0_25s), t, 1)
		}
	} else {
		w.fault = id_unknown_support_event
	}
	return true
}
