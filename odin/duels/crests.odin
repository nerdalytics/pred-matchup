package duels

clearBuff :: proc "contextless" (w: ^World, a: ^Actor) {
	a.buffReduction = 0
	a.buffMagicLife = 0
	a.stasis = a.buffMagicLife
	a.buffTenacity = a.stasis
	a.buffMove = a.buffTenacity
	a.buffPower = a.buffMove
	a.buffHit = a.buffPower
	a.buffVamp = a.buffHit
	a.buffSpeed = a.buffVamp
	a.slowImmune = 0
	a.buffReset = a.slowImmune
	a.buffRegen = a.buffReset
	a.buffReflect = a.buffRegen
	a.buffArmor = a.buffReflect
}

clearDebuff :: proc "contextless" (w: ^World, a: ^Actor) {
	a.gripDebuff = 0
	a.weaken = a.gripDebuff
	a.magicExpose = a.weaken
	a.expose = a.magicExpose
	a.ground = a.expose
}

impaired :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> bool {
	return immobilized(w, a, t) || a.silenceUntil > t || a.slowUntil > t || a.blight > t || a.ground != 0 || a.weaken != 0 || a.expose != 0 || a.magicExpose != 0
}

crestSlow :: proc "contextless" (w: ^World, a: ^Actor, t: f64, n: f64, d: f64, decayValue: f64 = 0) {
	if a.immuneUntil <= t && a.slowImmune == 0 && !(a.slowUntil > t && a.slow > n) {
		a.slow = n
		a.slowUntil = t + d
		a.slowDuration = decayValue != 0 ? d : 0
	}
}

spore :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, x: f64, y: f64, r: f64) -> bool {
	if a.hp > f64(0.4) * a.maxHp || !(living(w, a, t)) || dist(w, a.x, a.y, x, y) > r || a.ground != 0 ||
		immobilized(w, a, t) || a.sporeReady > t || !(living(w, b, t)) {
		return false
	}
	a.sporeReady = t + 5
	a.airborne = t + 1
	travel(w, a, b, -600)
	return true
}

crestField :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	i, id, n, r, start, x, y: f64
	id = a.crest
	start = a.fieldStart
	x = a.fieldX
	y = a.fieldY
	if id == id_tempest {
		if t >= start + 7 {
			a.field = 0
		} else if t >= a.fieldNext {
			a.fieldNext = t + 1
			if areaHit(w, a, b, t, 900) {
				for i = 0; i < 3; i += 1 {
					n = a.fieldDamage * (i != 0 ? f64(0.2) : 1)
					heal(w, a, f64(0.35) * hit(w, a, b, n, MAGICAL, t), t)
				}
			}
		}
	} else if id == id_iceskorn_talons {
		if t >= start + 8 {
			a.field = 0
			return
		}
		if a.hp != 0 && dist(w, a.x, a.y, x, y) <= 700 {
			a.buffMove = f64(0.12)
			a.buffPower = a.buffMove
			a.buffUntil = t + 3
		}
		if living(w, b, t) && dist(w, b.x, b.y, x, y) <= 700 {
			crestSlow(w, b, t, f64(0.1), STEP)
		}
	} else if id == id_winters_fury {
		if living(w, b, t) && dist(w, b.x, b.y, x, y) <= 800 * min(1, (t - start) / 3) {
			a.field = 0
			hit(w, a, b, a.fieldDamage, MAGICAL, t)
			crestSlow(w, b, t, f64(0.5), f64(2.5), 1)
			b.magicExpose = f64(0.1)
			b.crestMagicExposeUntil = t + 3
			b.debuffUntil = max(b.debuffUntil, t + 3)
		}
		if t >= start + 3 {
			a.field = 0
		}
	} else if id == id_gamma_gloop {
		if start < 0 {
			if elevated(w, a, t) {
				return
			}
			start = t
			a.fieldStart = start
			x = a.x
			a.fieldX = x
			y = a.y
			a.fieldY = y
		}
		if t >= start + 5 {
			a.field = 0
			return
		}
		if living(w, b, t) && dist(w, b.x, b.y, x, y) <= 550 {
			if start == t {
				hit(w, a, b, a.fieldDamage, MAGICAL, t)
				if b.immuneUntil <= t {
					b.ground = 1
					b.crestGroundUntil = t + f64(1.5)
					b.debuffUntil = max(b.debuffUntil, t + f64(1.5))
				}
			}
			crestSlow(w, b, t, f64(0.3), STEP)
		}
	} else if id == id_florescence {
		if t >= a.fieldExpiry {
			a.field = 0
			return
		}
		r = t == start ? 110 : 300
		if spore(w, a, b, t, x, y, r) {
			a.fieldExpiry = min(a.fieldExpiry, t + 12)
		}
		if spore(w, b, a, t, x, y, r) {
			a.fieldExpiry = min(a.fieldExpiry, t + 12)
		}
	}
}

activate :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	amountValue, dealt, i, id, n, radius: f64
	id = a.crest
	if a.restrainUntil > t || a.stasis != 0 || a.hp == 0 {
		return
	}
	radius = 1500
	if id == id_rift_walkers {
		radius = 1025
	} else if id == id_abyssal_dart {
		radius = 2350
	} else if id == id_gravitum {
		radius = infinity()
	} else if (id == id_gamma_gloop || id == id_judgement || id == id_saphirs_mantle) {
		radius = 550
	} else if id == id_iceskorn_talons {
		radius = 700
	} else if id == id_nex {
		radius = 950
	} else if id == id_tempest {
		radius = 900
	}
	if gap(w, a, b) > radius {
		return
	}
	if (id == id_nex || id == id_pacifier || id == id_typhoon || id == id_rift_walkers) && (a.rootUntil > t ||
		a.ground != 0) {
		return
	}
	if (a.ccUntil > t || a.silenceUntil > t) && (id != id_liberator && id != id_witchstalker &&
		id != id_brutallax && id != id_reclamation) {
		return
	}
	if (id == id_nyr_warboots || id == id_judgement || id == id_soulbearer || id == id_sanctification ||
		id == id_tranquility) && a.hp > a.maxHp * f64(0.8) {
		return
	}
	if (id == id_liberator || id == id_witchstalker) && !(impaired(w, a, t)) && a.hp > a.maxHp * f64(0.5) {
		return
	}
	if id == id_pacifier && (b.hp >= b.maxHp * f64(0.2) && t < 3 && a.recastUntil <= t || a.recastUntil != 0 &&
		a.recastUntil <= t && a.originalReady > t) {
		return
	}
	if id == id_nex && a.sows == 0 && t < 2 {
		return
	}
	if id == id_typhoon && (a.cycloneUntil <= t || a.cyclone < 4 || a.hp > a.maxHp * f64(0.4) &&
		gap(w, a, b) <= a.attackReach) {
		return
	}
	if (id == id_reclamation || id == id_brutallax) && !(impaired(w, a, t)) {
		return
	}
	if id == id_epoch && a.hp > a.maxHp * f64(0.25) {
		return
	}
	if id == id_florescence && a.hp > a.maxHp * f64(0.4) {
		return
	}
	// Unfinished quests have no active. Support charges need a second ally.
	if id == id_warlock_crest || id == id_marksman_crest || id == id_magician_crest ||
		id == id_sharpshooter_crest || id == id_wizard_crest || id == id_rogue_crest ||
		id == id_assassin_crest || id == id_occult_crest || id == id_warrior_crest ||
		id == id_champion_crest || id == id_titan_crest || id == id_goliath_crest ||
		id == id_guardian_crest || id == id_warden_crest || id == id_consort_crest ||
		id == id_keeper_crest {
		a.crestReady = infinity()
		return
	}
	a.crestReady = infinity()
	a.activations += 1
	if (id == id_nex || id == id_pacifier || id == id_typhoon) {
		travel(w, a, b, a.hp <= a.maxHp * f64(0.4) && id != id_nex ? -400 : 400)
	}
	if id == id_pacifier {
		a.pacifierUntil = t + 3
		a.pacifierRaw = 30 + f64(0.25) * bonusPower(w, a)
		a.killWindow = t + 3
		a.crestReady = a.recastUntil > t ? a.originalReady : t + 135
		a.originalReady = a.crestReady
		a.recastUntil = 0
	} else if id == id_witchstalker {
		a.witchRate = impaired(w, a, t) ? f64(0.08) : f64(0.04)
		cleanse(w, a, t)
		a.witchUntil = t + 8
	} else if id == id_obelisk {
		a.crestReady = t + 12
		a.obelisk = 50 + f64(0.15) * magic(w, a) + 6 * (a.cond_obeliskSouls + a.souls)
	} else if id == id_abyssal_dart {
		a.dart = 1
		a.dartAt = t + gap(w, a, b) / 5250
		a.dartDamage = 80 + f64(0.2) * bonusPower(w, a)
	} else if id == id_judgement {
		a.crestReady = t + 10
		amountValue = f64(0.3) * bonusPower(w, a) + f64(0.08) * (a.maxHp - a.hp)
		if living(w, b, t) && hit(w, a, b, 70 + f64(0.4) * physical(w, a), MAGICAL, t) != 0 {
			heal(w, a, amountValue, t)
		}
	} else if id == id_saphirs_mantle {
		dealt = living(w, b, t) ? hit(w, a, b, 60 + f64(0.0125) * bonusHealth(w, a), TRUE_DAMAGE, t) : 0
		a.mantleBonus = a.maxHp * f64(0.1)
		a.maxHp += a.mantleBonus
		a.hp += a.mantleBonus
		a.mantleUntil = t + 6
		a.mantleGrowth = dealt * f64(0.2)
	} else if id == id_nex {
		n = 0
		for i = 0; i < a.sows; i += 1 {
			if a.sowUntil[int(i)] > t {
				n += a.sowAmount[int(i)]
			}
		}
		a.sows = 0
		if areaHit(w, a, b, t, 550) {
			hit(w, a, b, bonusPower(w, a) + n, PHYSICAL, t)
			crestSlow(w, b, t, f64(0.2), 1)
		}
	} else if id == id_exodus {
		if living(w, b, t) {
			hit(w, a, b, 90 + f64(0.8) * bonusPower(w, a), MAGICAL, t)
			if b.hp != 0 && b.immuneUntil <= t {
				if applyControl(w, a, b, t, 0, f64(0.1), 0, 0) {
					immobilize(w, a, b, t)
				}
				if displaceable(w, b, t) {
					displace(w, b, a, -350)
				}
				b.expose = f64(0.2)
				b.crestExposeUntil = t + 1
				b.debuffUntil = max(b.debuffUntil, t + 1)
			}
		}
	} else if (id == id_iceskorn_talons || id == id_gamma_gloop || id == id_winters_fury || id == id_tempest ||
		id == id_florescence) {
		a.field = 1
		a.fieldX = a.x
		a.fieldY = a.y
		a.fieldNext = t
		a.fieldStart = a.fieldNext
		if id == id_iceskorn_talons {
			a.crestReady = t + 45
		}
		if id == id_gamma_gloop {
			a.fieldStart = -1
			a.fieldDamage = 80 + f64(0.03) * bonusHealth(w, a)
		}
		if id == id_winters_fury {
			a.fieldDamage = 100 + f64(0.2) * magic(w, a)
		}
		if id == id_tempest {
			a.fieldDamage = 15 + f64(0.15) * magic(w, a)
		}
		if id == id_florescence {
			a.fieldExpiry = t + 150
		}
		crestField(w, a, b, t)
	} else if id == id_typhoon {
		a.crestReady = t + 45
	} else if id == id_nyr_warboots {
		a.bootsUntil = t + 5
		a.buffUntil = t + 5
		a.buffRegen = f64(0.03) * a.maxHp
	} else if id == id_time_flux_band {
		a.rewindAt = t + 4
		a.rewindX = a.x
		a.rewindY = a.y
		a.buffUntil = t + 4
		a.buffMove = f64(0.15)
		a.buffReset = 1
	} else if id == id_liberator {
		n = 80 + bonusPower(w, a)
		cleanse(w, a, t)
		protect(w, a, n, t + f64(2.5), t)
	} else if id == id_eviscerator {
		a.buffSpeed = 20
		a.buffVamp = 8
		a.buffHit = f64(0.1) * physical(w, a)
		a.buffUntil = t + 6
	} else if id == id_ortus {
		a.buffPower = f64(0.1)
		a.buffMove = f64(0.2)
		a.buffUntil = t + 7
	} else if id == id_brutallax {
		cleanse(w, a, t)
		a.buffTenacity = 100
		a.buffUntil = t + 4
	} else if id == id_gravitum {
		if living(w, b, t) {
			hit(w, a, b, 80 + f64(0.2) * bonusPower(w, a), TRUE_DAMAGE, t)
			if b.hp != 0 {
				b.ground = 1
				b.crestGroundUntil = t + 2
				b.debuffUntil = max(b.debuffUntil, t + 2)
			}
		}
	} else if id == id_epoch {
		a.stasis = 1
		a.buffUntil = t + f64(2.5)
	} else if id == id_soulbearer {
		protect(w, a, 80 + f64(0.3) * magic(w, a) + f64(0.05) * a.maxMana, t + 8, t)
		a.buffMagicLife = 20
		a.buffMove = f64(0.1)
		a.buffUntil = t + 8
	} else if id == id_voidgazer {
		if living(w, b, t) {
			hit(w, a, b, 100 + f64(0.35) * magic(w, a), MAGICAL, t)
			if b.hp != 0 {
				b.expose = f64(0.15)
				b.crestExposeUntil = t + 3
				b.debuffUntil = max(b.debuffUntil, t + 3)
				crestSlow(w, b, t, f64(0.35), 2)
			}
		}
	} else if id == id_razorback {
		a.buffArmor = f64(0.2)
		a.buffReflect = f64(0.15)
		a.buffUntil = t + 5
	} else if id == id_silentium {
		if living(w, b, t) {
			hit(w, a, b, 50 + f64(0.2) * magic(w, a) + f64(0.2) * bonusPower(w, a), MAGICAL, t)
			if b.hp != 0 {
				applyControl(w, a, b, t, id_silence, f64(0.75), 0, 0)
			}
		}
	} else if id == id_leafsong {
		a.buffMove = f64(0.3)
		a.slowImmune = 1
		a.buffUntil = t + 4
	} else if id == id_reclamation {
		cleanse(w, a, t)
	} else if id == id_rift_walkers {
		travel(w, a, b, 400)
		if living(w, b, t) && gap(w, a, b) <= 625 && displaceable(w, b, t) {
			displace(w, b, a, 625)
		}
	} else if id == id_pygmy_dust {
		if living(w, b, t) {
			b.weaken = f64(0.3)
			b.crestWeakenUntil = t + f64(3.5)
			b.debuffUntil = max(b.debuffUntil, t + f64(3.5))
			crestSlow(w, b, t, f64(0.4), f64(3.5))
		}
	} else if id == id_tranquility {
		heal(w, a, 150 + f64(0.7) * magic(w, a), t, 1)
		a.buffReduction = f64(0.1)
		a.buffUntil = t + 2
		a.crestReady = t + 40
	} else if id == id_sanctification {
		protect(w, a, 150 + f64(0.08) * a.maxHp, t + 3, t, id_sanctified)
	}
}

crestHit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, kind: f64, slot: f64, lost: f64) {
	i, id, n: f64
	id = a.crest
	if lost != 0 && (b.crest == id_titan_crest || b.crest == id_goliath_crest) {
		b.questRegenUntil = t + 10
	}
	if lost != 0 && (id == id_warrior_crest || id == id_champion_crest) {
		a.questRegenUntil = t + 10
	}
	if (id == id_marksman_crest || id == id_sharpshooter_crest) && slot == BASIC {
		heal(w, a, 1, t)
	} else if slot < BASIC && (id == id_rogue_crest || id == id_assassin_crest ||
		id == id_occult_crest || id == id_warlock_crest) {
		heal(w, a, 3, t)
	} else if (id == id_magician_crest || id == id_wizard_crest) && slot < BASIC {
		a.mana = min(a.maxMana, a.mana + 4)
	} else if id == id_pacifier && a.pacifierUntil > t && kind == PHYSICAL {
		n = a.pacifierRaw * (b.hp + lost < b.maxHp * f64(0.2) ? f64(2.5) : 1)
		a.pacifierUntil = 0
		if b.hp != 0 {
			hit(w, a, b, n, PHYSICAL, t)
		}
	} else if id == id_witchstalker && a.witchUntil > t && lost != 0 {
		a.witchUntil = 0
		heal(w, a, hit(w, a, b, b.maxHp * a.witchRate, TRUE_DAMAGE, t), t)
	} else if id == id_obelisk && a.obelisk != 0 && slot == BASIC {
		n = a.obelisk
		a.obelisk = 0
		b.condemned = t + 3
		if b.hp != 0 {
			hit(w, a, b, n, MAGICAL, t)
		}
	} else if id == id_typhoon && slot == BASIC {
		a.cyclone = a.cycloneUntil > t ? min(4, a.cyclone + 1) : 1
		a.cycloneUntil = t + 3
		a.cycloneSpeed = a.cyclone * (3 + f64(0.03) * magic(w, a))
	} else if id == id_brutallax && slot == BASIC && a.buffUntil > t {
		a.buffUntil += f64(0.5)
	} else if id == id_nex && lost != 0 && a.crestReady <= t {
		n = 0
		for i = 0; i < a.sows; i += 1 {
			if a.sowUntil[int(i)] > t {
				a.sowUntil[int(n)] = a.sowUntil[int(i)]
				a.sowAmount[int(n)] = a.sowAmount[int(i)]
				n += 1
			}
		}
		if !has_room(w, n, len(a.sowUntil)) { return }
		a.sowUntil[int(n)] = t + 4
		a.sowAmount[int(n)] = lost * (isArea(w, a, slot) ? f64(0.08) : f64(0.18))
		a.sows = n + 1
	} else if id == id_ortus && lost != 0 {
		b.ortusUntil = t + 5
	}
	if b.hp == 0 && b.crestClaimed == 0 && b.revivalAt == 0 && b.reviveAt == 0 {
		b.crestClaimed = 1
		if a.killWindow > t && a.hp != 0 {
			a.recastUntil = t + 6
			a.crestReady = t
			a.killWindow = 0
		}
		if b.condemned > t && a.hp != 0 {
			a.souls += 1
			a.obeliskPower = a.souls * a.magicFactor
		}
		if b.ortusUntil != 0 && b.ortusUntil >= t && a.buffUntil > t && a.hp != 0 {
			a.buffUntil = t + 7
			a.ortusPower += 3
		}
	}
}

crestTick :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	if a.crestGroundUntil != 0 && a.crestGroundUntil <= t {
		a.crestGroundUntil = 0
		a.ground = 0
	}
	if a.crestExposeUntil != 0 && a.crestExposeUntil <= t {
		a.crestExposeUntil = 0
		a.expose = 0
	}
	if a.crestMagicExposeUntil != 0 && a.crestMagicExposeUntil <= t {
		a.crestMagicExposeUntil = 0
		a.magicExpose = 0
	}
	if a.crestWeakenUntil != 0 && a.crestWeakenUntil <= t {
		a.crestWeakenUntil = 0
		a.weaken = 0
	}
	if a.hp != 0 && a.field != 0 {
		crestField(w, a, b, t)
	}
	if a.dart != 0 && t >= a.dartAt {
		if b.hp == 0 || b.stasis != 0 || t >= a.dartAt + f64(2.5) {
			a.dart = 0
		} else {
			if a.dart == 1 {
				a.dart = 2
				hit(w, a, b, 10, TRUE_DAMAGE, t)
			}
			if b.hp != 0 && a.rootUntil <= t && a.ground == 0 && a.ccUntil <= t && a.silenceUntil <= t &&
				a.stasis == 0 && a.hp != 0 {
				a.dart = 0
				moveTo(w, a, b.x, b.y)
				hit(w, a, b, a.dartDamage, PHYSICAL, t)
				crestSlow(w, b, t, f64(0.7), 1)
			}
		}
	}
	if a.cycloneUntil != 0 && a.cycloneUntil <= t {
		a.cycloneUntil = 0
		a.cycloneSpeed = a.cycloneUntil
		a.cyclone = a.cycloneSpeed
	}
	if a.rewindAt != 0 && a.rewindAt <= t {
		moveTo(w, a, a.rewindX, a.rewindY)
		a.rewindAt = 0
	}
	if a.hp != 0 && a.mantleUntil != 0 && a.mantleUntil <= t {
		a.maxHp += a.mantleGrowth - a.mantleBonus
		a.hp = max(1, min(a.maxHp, a.hp + a.mantleGrowth - a.mantleBonus))
		a.mantleUntil = 0
	}
	if a.questRegenUntil >= t && t > 0 {
		tank := a.crest == id_titan_crest || a.crest == id_goliath_crest
		rate := tank ? f64(0.001) * a.maxHp : f64(0.008) * physical(w, a)
		heal(w, a, STEP * rate, t)
	}
}
