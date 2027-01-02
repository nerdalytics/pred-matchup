package duels

resetSkills :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	a.cd[SECONDARY] = t
	a.cd[ALTERNATE] = a.cd[SECONDARY]
	a.cd[PRIMARY] = a.cd[ALTERNATE]
	a.grenades = 0
	a.restock = a.grenades
	a.chargeSecond = a.restock
	a.chargeFirst = a.chargeSecond
	a.chargeSlot = a.chargeFirst
	a.resets += 1
}

infusionCount :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	if a.infusionUntil <= t {
		return 0
	}
	return a.infusionStacks != 0 ? a.infusionStacks : a.cond_augment_the_fey_natural_infusion
}

infusionCooldown :: proc "contextless" (w: ^World, a: ^Actor, s: f64, t: f64) -> f64 {
	initial, n, rating: f64
	initial = a.cond_augment_the_fey_natural_infusion
	n = infusionCount(w, a, t)
	rating = a.abilityHaste + (s == ULTIMATE ? a.ultimateHaste : 0)
	a.hasteAtCast[int(s)] = rating + 10 * (n - initial)
	return a.cooldown[int(s)] * (100 + rating) / (100 + a.hasteAtCast[int(s)])
}

spendTrap :: proc "contextless" (w: ^World, a: ^Actor, t: f64, cooldown: f64) {
	capacity, charges, next: f64
	capacity = a.aug == id_sting_operation ? 4 : 2
	charges = a.trapUsed != 0 ? a.trapCharges : capacity
	next = a.cd[PRIMARY]
	for charges < capacity && next <= t {
		charges += 1
		next += cooldown
	}
	a.cd[PRIMARY] = charges == capacity ? t + cooldown : next
	a.trapCharges = charges - 1
	a.trapUsed = 1
}

copyTrap :: proc "contextless" (w: ^World, a: ^Actor, i: f64, j: f64) {
	a.trapX[int(i)] = a.trapX[int(j)]
	a.trapY[int(i)] = a.trapY[int(j)]
	a.trapArmed[int(i)] = a.trapArmed[int(j)]
	a.trapExpires[int(i)] = a.trapExpires[int(j)]
	a.trapID[int(i)] = a.trapID[int(j)]
}

placeTrap :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64) {
	i, lands: f64
	lands = t + gap(w, a, b) / a.projSpeed[PRIMARY]
	if a.traps >= 5 {
		for i = 0; i < 4; i += 1 {
			copyTrap(w, a, i, i + 1)
		}
		a.traps -= 1
	}
	i = a.traps
	a.trapX[int(i)] = b.x
	a.trapY[int(i)] = b.y
	a.trapArmed[int(i)] = lands + a.delay[PRIMARY]
	a.trapExpires[int(i)] = lands + 35 + 5 * a.rank[PRIMARY]
	a.trapID[int(i)] = c
	a.traps += 1
}

checkTraps :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	i, n: f64
	n = 0
	for i = 0; i < a.traps; i += 1 {
		if t >= a.trapExpires[int(i)] {
			continue
		}
		if t >= a.trapArmed[int(i)] && b.hp != 0 && b.stasis == 0 && !(elevated(w, b, t)) &&
			dist(w, a.trapX[int(i)], a.trapY[int(i)], b.x, b.y) <= (a.aug == id_sting_operation ? 180 : 150) {
			resolveSpell(w, a, b, t, a.trapID[int(i)], 1, 0, 0)
		} else {
			if n != i {
				copyTrap(w, a, n, i)
			}
			n += 1
		}
	}
	a.traps = n
}

pendingHits :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	i, n: f64
	n = 0
	for i = 0; i < b.pendingHits; i += 1 {
		if b.impactAt[int(i)] > t {
			b.impactAt[int(n)] = b.impactAt[int(i)]
			b.impactID[int(n)] = b.impactID[int(i)]
			b.impactX[int(n)] = b.impactX[int(i)]
			b.impactY[int(n)] = b.impactY[int(i)]
			n += 1
		} else if b.hp != 0 && b.stasis == 0 {
			if a.hero == id_the_fey {
				flyTrap(w, a, b, t, b.impactID[int(i)], b.impactX[int(i)], b.impactY[int(i)])
			} else {
				resolveSpell(w, a, b, t, b.impactID[int(i)], 1, 0, 0)
			}
		}
	}
	b.pendingHits = n
}

dusk :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64) {
	dealt, i, j, killed, raw, stacks: f64
	stacks = vengeance(w, a, t)
	if stacks == 0 || b.hp == 0 || b.stasis != 0 {
		return
	}
	raw = 0
	for i = 0; i < 2; i += 1 {
		j = row(w, a, PRIMARY, i)
		raw += amount(w, a, b, j) * (a.perVengeance[int(j)] != 0 ? stacks : 1)
	}
	if !(blocked(w, a, b, t, c)) {
		slow(w, b, t, f64(0.3), f64(1.5))
	}
	dealt = spellHit(w, a, b, t, c, raw, PHYSICAL)
	a.vengeanceUntil = 0
	a.vengeance = a.vengeanceUntil
	killed = (b.hp == 0 && b.takedownAt == t ? 1.0 : 0.0)
	if dealt != 0 {
		spellEffects(w, a, b, t, PRIMARY)
	}
	if killed != 0 {
		a.cd[PRIMARY] = t
		a.mana = min(a.maxMana, a.mana + f64(0.35) * a.cost[PRIMARY])
		a.resets += 1
	}
}

castSkill :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, s: f64, certain: f64 = 0) {
	c, d, duration, freeValue, gem, h, j, landed, slot, targeted, trap, until, waltz: f64
	h = a.hero
	slot = f64(i64(s) % i64(4))
	if h == id_morigesh && slot == ULTIMATE && !(a.doll != 0 && b.hp != 0 && b.stasis == 0) {
		return
	}
	if h == id_kira && slot == PRIMARY && vengeance(w, a, t) == 0 {
		return
	}
	if !(canStart(w, a, s, t)) {
		return
	}
	if slot == ULTIMATE && a.reloadUntil > t {
		a.reloadUntil = 0
	}
	freeValue = (h == id_feng_mao && slot == ULTIMATE && a.shatterUntil > t ? 1.0 : 0.0)
	if freeValue != 0 {
		a.shatterUntil = 0
	}
	waltz = (a.aug == id_kinetic_waltz && a.melee != 0 && slot == PRIMARY ? 1.0 : 0.0)
	duration = a.aug == id_natural_infusion ? infusionCooldown(w, a, s, t) : a.cooldown[int(s)]
	trap = (h == id_murdock && slot == PRIMARY ? 1.0 : 0.0)
	if trap != 0 {
		spendTrap(w, a, t, duration)
	} else {
		a.cd[int(slot)] = t + duration * (waltz != 0 ? f64(0.7) : 1)
	}
	a.casts += 1
	c = newCast(w, a, s)
	if h == id_eden && slot == ULTIMATE {
		a.heat = 0
		if a.aug == id_limit_break_echo {
			resetSkills(w, a, t)
		}
	} else if freeValue == 0 {
		a.mana = max(0, a.mana - a.cost[int(s)])
	}
	if a.eternal == id_aion && a.aions < 5 {
		a.aionTime[int(a.aions)] = t + 8
		a.aions += 1
	}
	if h == id_faith && a.aug == id_libellus {
		storeTome(w, a, t)
	}
	itemCast(w, a, b, s, t)
	blessCast(w, a, b, s, t)
	prepareCast(w, a, b, s, t)
	if a.hp <= 0 {
		return
	}
	if h == id_eden && slot == SECONDARY {
		shiftEden(w, a)
		return
	}
	if shieldBlocks(w, a, b, t, slot) {
		return
	}
	gem = (h == id_maco && slot == PRIMARY && a.support != 0 && a.hp < a.maxHp ? 1.0 : 0.0)
	if h == id_grim_exe && slot == ALTERNATE {
		a.energyShield = t + f64(1.5)
		return
	}
	if h == id_murdock && slot == SECONDARY {
		a.sirens = a.sirenUntil > t ? min(5, a.sirens + 1) : 1
		a.haste = spellAmount(w, a, a, s) * a.sirens
		a.hasteUntil = t + 4
		a.sirenUntil = a.hasteUntil
		return
	}
	if h == id_kira && slot == PRIMARY {
		dusk(w, a, b, t, c)
		return
	}
	if heroCast(w, a, b, t, c, s, slot, gem, certain) {
		return
	}
	targeted = (h == id_grim_exe && slot == ULTIMATE || h == id_eden && a.melee != 0 && slot == ALTERNATE ? 1.0 : 0.0)
	landed = (targeted != 0 || rand(w) < (certain != 0 ? 1 : f64(0.8)) && gem == 0 ? 1.0 : 0.0)
	if slot == ULTIMATE && (h == id_murdock || h == id_grim_exe || h == id_eden) {
		until = t + (h == id_eden ? f64(0.25) : (h == id_murdock ? f64(0.667) : f64(0.5)))
		j = schedule(w, a, c, id_aimed, until, 1, 0, until)
		a.v1[int(j)] = landed
		return
	}
	if trap != 0 {
		if landed != 0 {
			placeTrap(w, a, b, t, c)
		}
		return
	}
	if a.delay[int(s)] != 0 {
		if landed != 0 {
			d = a.projSpeed[int(s)] != 0 ? gap(w, a, b) / a.projSpeed[int(s)] : 0
			if !has_room(w, b.pendingHits, len(b.impactAt)) { return }
			b.impactAt[int(b.pendingHits)] = t + a.delay[int(s)] + d
			b.impactID[int(b.pendingHits)] = c
			b.pendingHits += 1
		}
		return
	}
	resolveSpell(w, a, b, t, c, landed, gem, waltz)
}

resolveSpell :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, landed: f64, gem: f64, waltz: f64) {
	buckshot, contactValue, damage, dealt, duration, falloff, h, hits, i, j, k, kind, s, slot, spin, value: f64
	s = a.castSlot[int(c)]
	slot = f64(i64(s) % i64(4))
	h = a.hero
	spin = (h == id_eden && a.melee != 0 && slot == PRIMARY && gap(w, a, b) <= 550 ? 1.0 : 0.0)
	if (landed != 0 || spin != 0) && a.offensive[int(s)] != 0 && blocked(w, a, b, t, c) {
		return
	}
	if a.control[int(s)] == id_cleanse {
		cleanse(w, a, t)
		if h == id_terra {
			a.terraUntil = t + a.duration[int(s)]
			a.terraTenacity = a.value[int(a.field_Active_tenacity)]
			a.terraArmor = a.value[int(a.field_Active_armor)]
		}
	}
	if landed != 0 {
		if h == id_eden {
			if a.melee != 0 && slot == ALTERNATE {
				travel(w, a, b, 1300)
				slow(w, b, t, f64(0.4), 1)
			} else if a.melee != 0 && slot == PRIMARY {
				slow(w, b, t, f64(0.5), f64(1.25))
			} else if slot == ULTIMATE {
				slow(w, b, t, a.melee != 0 ? f64(0.15) : f64(0.4), a.melee != 0 ? f64(0.5) : f64(1.5))
			}
		}
		if applySkill(w, a, b, t, s) {
			immobilize(w, a, b, t)
		}
		if slot == PRIMARY && a.aug == id_disc_of_demise {
			a.cd[PRIMARY] -= (a.cd[PRIMARY] - t) * f64(0.12)
		}
		if slot == PRIMARY && a.aug == id_photon_efficiency {
			a.cd[PRIMARY] -= a.cooldown[int(s)] * f64(0.15)
		}
	}
	dealt = 0
	for i = 0; i < 4; i += 1 {
		j = row(w, a, s, i)
		if j == 0 {
			break
		}
		kind = a.kind[int(j)]
		if (kind == HEAL || kind == SHIELD) {
			if h == id_maco && (slot == PRIMARY ? (gem == 0 ? 1.0 : 0.0) : (landed == 0 ? 1.0 : 0.0)) != 0 {
				continue
			}
			if kind == HEAL {
				heal(w, a, amount(w, a, a, j), t, 1)
			} else {
				duration = h == id_maco || a.aug == id_polarity_strike ? f64(3.5) : (h == id_muriel ? 4 : 3)
				protect(w, a, amount(w, a, a, j), t + duration, t)
				if a.aug == id_circuit_reset && slot == SECONDARY {
					for k = 0; k < 4; k += 1 {
						refundSlot(w, a, t, k, 0, f64(1.5))
					}
				}
			}
			continue
		}
		value = amount(w, a, b, j)
		if a.isHaste[int(j)] != 0 {
			haste(w, a, t, value, h == id_zarus ? f64(3.5) : 4)
		}
		contactValue = a.meleeSpin[int(j)] != 0 ? spin : landed
		if contactValue != 0 && (kind == PHYSICAL || kind == MAGICAL || kind == TRUE_DAMAGE) {
			buckshot = (h == id_murdock && slot == ALTERNATE ? 1.0 : 0.0)
			falloff = buckshot != 0 ? 1 - f64(0.5) * min(1, gap(w, a, b) / 1550) : 1
			hits = a.rowHits[int(j)]
			damage = spellHit(w, a, b, t, c, value * hits * falloff * (waltz != 0 ? f64(0.9) : 1), kind)
			dealt += damage
			if h == id_eden {
				edenHeat(w, a, t, slot, damage, hits)
			}
			if buckshot != 0 {
				b.buckshotUntil = t + 4
			}
		}
	}
	if dealt != 0 {
		spellEffects(w, a, b, t, s, waltz)
	}
}
