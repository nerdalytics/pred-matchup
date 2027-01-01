package duels

// Match fight.js action priority on open ground. Decisions can inspect
// cooldowns, reach and control without rolling the eventual attack.
// Rolling early changes the seed for both participants.

wukongReady :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, s: f64, t: f64, d: f64) -> bool {
	armor, raw, slot: f64
	slot = f64(i64(s) % i64(4))
	if s >= 4 {
		if slot == PRIMARY {
			return d > a.attackReach
		}
		if slot == SECONDARY {
			return d <= 1200
		}
		return d <= 850
	}
	if slot == PRIMARY {
		return d <= 750
	}
	if d > 550 {
		return false
	}
	if slot != ALTERNATE || a.support != 0 || b.channelUntil > t || !(displaceable(w, b, t)) {
		return true
	}
	raw = spellAmount(w, a, b, s)
	if b.hp <= raw {
		armor = penetrated(w, a, PHYSICAL, b.physical)
		return b.hp + shieldAmount(w, b, t) <= raw * 100 / (100 + max(0, armor))
	}
	return false
}

wukongPriority :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, s: f64, d: f64) -> f64 {
	slot: f64
	slot = f64(i64(s) % i64(4))
	if s >= 4 {
		if slot == PRIMARY {
			return 1
		}
		if slot == SECONDARY {
			return a.hp < a.maxHp / 2 || b.channelUntil > t ? 9 : 6
		}
		return d > a.attackReach ? 8 : 3
	}
	if slot == PRIMARY {
		return 5
	}
	if slot == SECONDARY {
		return a.hasteUntil > t ? 7 : 4
	}
	return a.support != 0 ? 10 : 2
}

chooseWukong :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, d: f64) -> f64 {
	best, choice, form, i, j, s, score: f64
	if a.ccUntil > t || a.channelUntil > t || a.stasis != 0 {
		return -1
	}
	best = 0
	choice = -1
	for i = 0; i < 2; i += 1 {
		form = i != 0 ? 4 - a.form : a.form
		if i != 0 {
			swapCooldowns(w, a, 4)
		}
		for j = 0; j < a.spellCount; j += 1 {
			s = a.order[int(j)] + form
			score = wukongPriority(w, a, b, t, s, d)
			if score > best && canCast(w, a, b, t, s, d) {
				choice = s
				best = score
			}
		}
	}
	if choice < 0 || choice - f64(i64(choice) % i64(4)) == a.form {
		swapCooldowns(w, a, 4)
	} else {
		a.form = 4 - a.form
		a.swapWukong = 1
	}
	return choice
}

canCast :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, s: f64, d: f64) -> bool {
	aug, bash, followValue, h, leap, shatter, slot, ult, volley: f64
	slot = f64(i64(s) % i64(4))
	h = a.hero
	aug = a.aug
	ult = (slot == ULTIMATE ? 1.0 : 0.0)
	shatter = (h == id_feng_mao && ult != 0 && a.shatterUntil > t ? 1.0 : 0.0)
	if a.cd[int(slot)] > t && !(ult != 0 && a.reloadUntil > t) && shatter == 0 && !(slot == PRIMARY &&
		a.trapCharges > 0) {
		return false
	}
	leap = ((h == id_countess || h == id_boris || h == id_bayle || h == id_kallari) && ult != 0 || h == id_serath && slot == PRIMARY ? 1.0 : 0.0)
	if (a.ground != 0 || a.rootUntil > t) && (a.type[int(s)] == id_MOBILITY || leap != 0) {
		return false
	}
	if !(canChain(w, a, b, s, t)) || !(canStart(w, a, s, t)) {
		return false
	}
	if h == id_greystone && ult != 0 && a.hp > a.maxHp * f64(0.35) {
		return false
	}
	if h == id_muriel && ult != 0 {
		return false
	}
	if h == id_zinx && ult != 0 {
		return a.mana >= a.cost[int(s)] && a.hp > 0 && a.hp < a.maxHp * f64(0.4)
	}
	if !(h == id_eden && ult != 0) && shatter == 0 && a.mana < a.cost[int(s)] && a.hasMana != 0 {
		return false
	}
	if ult != 0 {
		if h == id_boris {
			return d <= 1500
		}
		if (h == id_bayle || h == id_kallari) {
			return d <= 900
		}
		if h == id_scarlett {
			return d <= 960
		}
		if h == id_drongo {
			return d <= 1550
		}
		if h == id_murdock {
			return b.hp > 0
		}
	}
	if h == id_scarlett && slot == PRIMARY {
		return d <= 560
	}
	if h == id_riktor {
		return b.hp != 0 && (slot == ALTERNATE ? (d <= 1925 ? 1.0 : 0.0) : (d <= 550 && !(elevated(w, b, t)) ? 1.0 : 0.0)) != 0
	}
	if h == id_mourn && slot == ALTERNATE {
		return d <= 1750
	}
	if h == id_adele && (slot == ALTERNATE || slot == ULTIMATE) {
		return d <= (slot == ALTERNATE ? 1300 : 550)
	}
	if h == id_phase {
		if slot == ALTERNATE {
			return false
		}
		if slot == PRIMARY {
			return d <= 400
		}
		if slot == SECONDARY {
			return d <= (aug == id_final_flash ? 1610 : 2300)
		}
		return d <= a.attackReach
	}
	if h == id_wraith {
		if b.hp == 0 || d > 2600 {
			return false
		}
		if slot == ALTERNATE {
			return true
		}
		if a.snipeUntil > t {
			return false
		}
		if ult != 0 {
			return d <= 1450 + 100 * a.rank[ULTIMATE]
		}
		if d > a.attackReach {
			return false
		}
		if slot == PRIMARY {
			if a.mana < a.cost[int(s)] + a.cost[ALTERNATE] {
				return a.cd[ALTERNATE] > t
			}
			return a.cd[ALTERNATE] <= t + f64(3.5) - STEP
		}
		return true
	}
	if h == id_countess && slot == SECONDARY {
		return d <= 1200
	}
	if h == id_feng_mao && slot == PRIMARY {
		return d <= 900
	}
	if h == id_serath && slot == SECONDARY {
		return d <= 1350 && b.hp != 0
	}
	if h == id_sevarog && slot == ALTERNATE {
		return d <= 900 && b.hp != 0
	}
	if a.melee != 0 && a.hallowed == 0 && elevated(w, b, t) && a.healOnly[int(s)] == 0 &&
		a.type[int(s)] != id_RANGED {
		if !(slot == ALTERNATE && (h == id_narbash || h == id_khaimera)) {
			return false
		}
	}
	if h == id_eden && a.melee != 0 && slot == ALTERNATE {
		return d <= 1300
	}
	if h == id_shinbi && slot == PRIMARY {
		return d <= 1650 && b.hp != 0
	}
	if h == id_akeron && slot == SECONDARY {
		return d <= 1575 && b.hp != 0
	}
	if h == id_gideon {
		if ult != 0 {
			return d <= 950
		}
		if slot == SECONDARY {
			return d <= 725 + 75 * a.rank[SECONDARY] && a.mana >= a.cost[SECONDARY] + (available(w, a, ULTIMATE, t) ? a.cost[ULTIMATE] : 0)
		}
	}
	if h == id_lt_belica {
		if ult != 0 {
			return d <= 1800
		}
		if d > 1300 {
			return false
		}
		if slot != SECONDARY {
			return true
		}
		followValue = (a.cd[PRIMARY] <= t ? a.cost[PRIMARY] : 0) + (a.cd[ALTERNATE] <= t ? a.cost[ALTERNATE] : 0)
		return a.mana >= a.cost[SECONDARY] + followValue
	}
	if h == id_the_fey {
		if slot == SECONDARY {
			return d <= 1800
		}
		if slot == ALTERNATE {
			return d <= 1400
		}
	}
	if h == id_argus {
		if slot == ALTERNATE {
			return d <= 1550
		}
		if ult == 0 {
			return d <= a.attackReach
		}
		if d > 5000 && a.aug != id_infinite_obliteration {
			return false
		}
		if d > 1550 || a.cd[ALTERNATE] > t {
			return true
		}
		volley = spellAmount(w, a, b, s) * (1 + f64(1.5) * (1 - fraction(w, b))) * (2 + a.rank[ULTIMATE])
		return volley * 100 / (100 + b.magical) >= b.hp
	}
	if h == id_wukong {
		return wukongReady(w, a, b, s, t, d)
	}
	if h == id_steel {
		bash = (a.rushFollowUntil > t && a.rushFocus != 0 && d <= 550 && available(w, a, ALTERNATE, t) ? 1.0 : 0.0)
		if ult != 0 {
			return bash == 0 && d <= slamReach(w, a) && !(a.rootUntil > t || a.ground != 0)
		}
		if slot == PRIMARY {
			return d <= 900
		}
		if slot == ALTERNATE {
			return d <= 550
		}
		return bash == 0 && d <= 1300 && a.wallUntil <= t
	}
	if h == id_grux {
		if b.hp == 0 {
			return false
		}
		if slot == PRIMARY {
			return d <= 1800
		}
		if slot == SECONDARY {
			return d <= 1350
		}
		if slot == ALTERNATE {
			return d <= 450 && (a.hp < a.maxHp || t >= 1)
		}
		return d <= 550
	}
	if h == id_rampage {
		if slot == ALTERNATE {
			return d <= pounceReach(w, a, t)
		}
		if slot == PRIMARY {
			return d <= 4000
		}
		if slot == SECONDARY {
			return d <= 500
		}
	}
	if h == id_gadget && slot == SECONDARY && d > a.attackReach {
		return d <= 1750 && !(available(w, a, ALTERNATE, t)) && !(available(w, a, PRIMARY, t))
	}
	if h == id_adele && slot == SECONDARY {
		return d <= 800
	}
	if h == id_aurora && slot == PRIMARY && aug != id_glacial_thorns {
		return d > a.attackReach && d <= 900
	}
	if h == id_skylar {
		if slot == ALTERNATE && a.beamUntil > t {
			return false
		}
		if slot == SECONDARY {
			return d <= a.attackReach + 100
		}
	}
	if h == id_murdock && slot == PRIMARY {
		return d <= 1550
	}
	if h == id_murdock && slot == SECONDARY || h == id_grim_exe && slot == ALTERNATE {
		return d <= gunRange(w, a, t)
	}
	if h == id_howitzer && slot == PRIMARY {
		return d <= 2000
	}
	if h == id_sevarog && ult != 0 {
		return d <= 425 && b.hp != 0
	}
	if h == id_narbash {
		if slot == PRIMARY {
			return a.hp > 0 && a.hp < a.maxHp
		}
		if slot == ALTERNATE {
			return d <= 1500
		}
	}
	if h == id_morigesh {
		if ult != 0 {
			return a.doll != 0 && b.hp != 0 && b.stasis == 0
		}
		if slot == ALTERNATE {
			return d <= 1220 && b.hp != 0
		}
		if slot == PRIMARY {
			return d <= a.attackReach * (aug == id_cursed_infestation ? f64(1.1) : 1) && b.hp != 0
		}
	}
	if h == id_khaimera {
		if slot == PRIMARY {
			return d <= a.attackReach
		}
		if slot == SECONDARY {
			return a.hp < a.maxHp * f64(0.6)
		}
		if slot == ALTERNATE {
			return d <= (aug == id_feral_ambush ? 1265 : 1150) && (d > a.attackReach || a.unleashUntil <= t && b.hp < b.maxHp * f64(0.5))
		}
		if a.unleashUntil > t && d <= a.attackReach {
			return false
		}
	}
	if a.type[int(s)] == id_HEALING && a.healOnly[int(s)] != 0 && h != id_maco && a.support == 0 &&
		a.hp > f64(0.9) * a.maxHp {
		return false
	}
	if h == id_kira {
		if slot == PRIMARY {
			return b.hp != 0 && vengeance(w, a, t) > 0
		}
		if ult != 0 {
			return areaHit(w, a, b, t, 800)
		}
	}
	if h == id_yurei && slot == ALTERNATE {
		return d <= 1580 && b.hp != 0
	}
	if h == id_zarus && slot == ALTERNATE {
		return d <= 2100 && b.hp != 0
	}
	if h == id_murdock && slot == ALTERNATE {
		return d <= 1550 && b.hp != 0
	}
	if slot == PRIMARY && aug == id_wild_growth {
		return d <= f64(1.3) * max(a.attackReach, 1200)
	}
	if slot == ALTERNATE && aug == id_lunge_crunch {
		return d <= 1035
	}
	if slot == ALTERNATE && aug == id_infinite_impact {
		return true
	}
	return d <= (a.type[int(s)] == id_MOBILITY ? 900 : (a.melee != 0 ? 550 : max(a.attackReach, 1200))) && b.hp != 0
}

interruptDelay :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, s: f64, t: f64, d: f64) -> f64 {
	h, slot: f64
	h = a.hero
	slot = f64(i64(s) % i64(4))
	if h == id_adele && slot == ULTIMATE {
		return 0
	}
	if h == id_drongo && slot == ULTIMATE && displaceable(w, b, t) {
		return 0
	}
	if h == id_crunch && slot == ALTERNATE {
		return f64(0.25)
	}
	if slot == ALTERNATE && (h == id_riktor || h == id_mourn) {
		if !(displaceable(w, b, t)) {
			return infinity()
		}
		return h == id_riktor ? d / 3500 : abductCharge(w, d) + d / 5200
	}
	if h == id_muriel {
		return slot == ALTERNATE && d > 500 ? f64(1.1) : infinity()
	}
	if a.stun[int(s)] == 0 && (a.control[int(s)] != id_stun && a.control[int(s)] != id_silence &&
		a.control[int(s)] != id_suppress && a.control[int(s)] != id_suspend &&
		a.control[int(s)] != id_restrain && a.control[int(s)] != id_mesmerize &&
		a.control[int(s)] != id_fear) {
		return infinity()
	}
	if h == id_mourn {
		return d <= 250 ? 0 : f64(1.5)
	}
	if h == id_grux && slot == PRIMARY {
		return grabDelay(w, d)
	}
	if h == id_lt_belica && slot == PRIMARY {
		return a.windup[int(s)] + d * f64(0.3) / 1300
	}
	if h == id_narbash {
		return slot == ALTERNATE ? d / 3500 : f64(1.5)
	}
	if (h == id_renna || h == id_zarus) {
		return f64(1.5)
	}
	if h == id_howitzer {
		return max(f64(0.17), d / 2400)
	}
	if h == id_maco && slot == ULTIMATE {
		return 1
	}
	if h == id_terra {
		return f64(1.25)
	}
	if h == id_boris {
		return f64(2.5)
	}
	if (h == id_aurora || h == id_faith || h == id_kaelen) {
		return infinity()
	}
	return a.windup[int(s)]
}

counterSpell :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, d: f64) -> f64 {
	best, delay, fastest, i, s: f64
	if immune(w, b, t) || b.fengWard > t || b.energyShield > t {
		return -1
	}
	best = -1
	fastest = min(b.channelEnd, b.channelUntil) - t
	for i = 0; i < a.spellCount; i += 1 {
		s = a.order[int(i)] + a.form
		delay = ceil(interruptDelay(w, a, b, s, t, d) / STEP) * STEP
		if delay < fastest && canCast(w, a, b, t, s, d) {
			best = s
			fastest = delay
			if delay == 0 {
				break
			}
		}
	}
	return best
}

choose :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, d: f64) -> f64 {
	cc, counter, expiring, fengValue, finish, first, h, hold, hurt, i, s: f64
	h = a.hero
	if h == id_wukong {
		return chooseWukong(w, a, b, t, d)
	}
	hurt = (a.support != 0 && a.hp > 0 && a.hp < f64(0.82) * a.maxHp ? 1.0 : 0.0)
	fengValue = (h == id_feng_mao ? 1.0 : 0.0)
	finish = fengValue != 0 ? (d <= 550 && canExecute(w, a, b) ? 1.0 : 0.0) : (a.hemorrhage > t ? 1.0 : 0.0)
	expiring = (a.shatterUntil > t && a.shatterUntil <= t + 1 ? 1.0 : 0.0)
	hold = (fengValue != 0 && finish == 0 && expiring == 0 && a.hp > f64(0.35) * a.maxHp && w.end - t > 1 ? 1.0 : 0.0)
	if finish != 0 && a.enabled[ULTIMATE] != 0 && canCast(w, a, b, t, ULTIMATE, d) {
		return ULTIMATE
	}
	if b.channel != 0 {
		counter = counterSpell(w, a, b, t, d)
		if counter >= 0 {
			return counter
		}
	}
	if fengValue != 0 && d <= 550 {
		if canCast(w, a, b, t, PRIMARY, d) {
			return PRIMARY
		}
		if canCast(w, a, b, t, SECONDARY, d) {
			return SECONDARY
		}
	}
	if h == id_eden && changeForm(w, a, b, t, d) {
		return SECONDARY + a.form
	}
	if a.soulRip > t && canCast(w, a, b, t, SECONDARY, d) {
		return SECONDARY
	}
	cc = -1
	first = cc
	for i = 0; i < a.spellCount; i += 1 {
		s = a.order[int(i)] + a.form
		if hold != 0 && s == ULTIMATE || h == id_zinx && s == ALTERNATE {
			continue
		}
		if hurt == 0 && a.support != 0 && a.healOnly[int(s)] != 0 {
			continue
		}
		if !(canCast(w, a, b, t, s, d)) {
			continue
		}
		if hurt == 0 || a.sustain[int(s)] != 0 {
			return s
		}
		if cc < 0 && (a.stun[int(s)] != 0 || a.control[int(s)] != 0 && a.control[int(s)] != id_cleanse) {
			cc = s
		}
		if first < 0 {
			first = s
		}
	}
	return cc >= 0 ? cc : first
}

act :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64) {
	d, damage, i, n, s, spacing: f64
	if !(living(w, a, t)) || !(living(w, b, t)) {
		return
	}
	if a.melee != 0 && a.hallowed == 0 && b.airborne > t && (a.hero != id_mourn && a.hero != id_adele) {
		if !(a.hero == id_riktor && riplashReady(w, a, t) && gap(w, a, b) <= 1925) {
			return
		}
	}
	if a.crest != 0 && a.crestReady <= t {
		activate(w, a, b, t)
	}
	if a.hp == 0 || b.hp == 0 || a.stasis != 0 {
		return
	}
	if a.restrainUntil <= t && (a.ccUntil > t || a.silenceUntil > t || a.rootUntil > t) {
		for i = 0; i < a.spellCount; i += 1 {
			s = a.order[int(i)] + a.form
			if a.control[int(s)] == id_cleanse && a.cd[int(f64(i64(s) % i64(4)))] <= t && (a.hasMana == 0 ||
				a.mana >= a.cost[int(s)]) {
				castSkill(w, a, b, t, s, 1)
				a.castReady = max(t + f64(0.75), a.castReady)
				return
			}
		}
	}
	if a.ccUntil > t {
		return
	}
	move(w, a, b, t)
	supportFence(w, a, t)
	if a.channelUntil > t || a.hidden > t || a.airborne > t {
		return
	}
	d = gap(w, a, b)
	if a.has_fire_blossom != 0 && d < 550 && t >= a.flame {
		damage = 15 + f64(0.01) * (a.maxHp - a.baseHealth)
		n = a.flames
		a.flames += 1
		hit(w, a, b, damage * (1 + f64(0.05) * min(8, n)) * a.itemFactor, MAGICAL, t)
		a.flame = t + 1
	}
	if t >= a.castReady && t >= a.silenceUntil {
		s = choose(w, a, b, t, d)
		if s >= 0 {
			if a.swapWukong != 0 {
				castSkill(w, a, b, t, ULTIMATE)
				a.swapWukong = 0
				if a.hp == 0 || b.hp == 0 {
					return
				}
			}
			castSkill(w, a, b, t, s)
			spacing = a.hero == id_lt_belica && s == PRIMARY && available(w, a, ALTERNATE, t) ? f64(0.375) : f64(0.75)
			a.castReady = t + spacing
			a.next = max(a.next, t + f64(0.25))
			return
		}
	}
	if d <= attackRange(w, a, t) && b.hp != 0 {
		shoot(w, a, b, t)
	}
}
