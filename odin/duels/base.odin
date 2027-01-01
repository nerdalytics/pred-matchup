package duels

import "base:intrinsics"

// Equivalent to the unsigned 32-bit LCG in fight.js. The largest product
// fits in a binary64 mantissa. Preserve the order and number of draws,
// including misses and the initiative roll at the start of an active tick.
rand :: proc "contextless" (w: ^World) -> f64 {
	raw: f64
	raw = w.seed * 1664525 + 1013904223
	w.seed = raw - floor(raw / 4294967296) * 4294967296
	return w.seed / 4294967296
}

roll :: proc "contextless" (w: ^World) -> bool {
	return rand(w) < f64(0.8)
}

dist :: proc "contextless" (w: ^World, x: f64, y: f64, xx: f64, yy: f64) -> f64 {
	dx, dy: f64
	dx = x - xx
	dy = y - yy
	return intrinsics.sqrt(dx * dx + dy * dy)
}

gap :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor) -> f64 {
	return dist(w, a.x, a.y, b.x, b.y)
}

nearby :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, r: f64) -> bool {
	return b.hp > 0 && gap(w, a, b) <= r
}

living :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> bool {
	return a.hp > 0 && a.stasis == 0 && a.hidden <= t
}

areaHit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, r: f64) -> bool {
	return living(w, b, t) && gap(w, a, b) <= r
}

elevated :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> bool {
	return a.airborne > t || a.hoverUntil > t || a.highJumpUntil > t
}

immune :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> bool {
	return a.immuneUntil > t || a.reprisal > 0 && a.reprisalUntil > t
}

displaceable :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> bool {
	return !(immune(w, a, t) || a.obliteratorUntil > t && a.channelUntil >= t)
}

charge :: proc "contextless" (w: ^World, n: f64, g: f64) -> f64 {
	if n < 0 || n >= 100 {
		return n
	}
	return n + g >= 100 - f64(1e-09) ? 100 : n + g
}

travelGains :: proc "contextless" (w: ^World, a: ^Actor, d: f64) {
	g: f64
	if w.recovering == 0 && d > 0 {
		g = d / 10
		a.momentum = charge(w, a.momentum, g)
		a.tremor = charge(w, a.tremor, g)
		a.zeroG = charge(w, a.zeroG, g)
	}
}

moveTo :: proc "contextless" (w: ^World, a: ^Actor, x: f64, y: f64) {
	travelGains(w, a, dist(w, a.x, a.y, x, y))
	a.x = x
	a.y = y
}

displaceXY :: proc "contextless" (w: ^World, a: ^Actor, x: f64, y: f64, n: f64) -> f64 {
	d, step: f64
	d = dist(w, a.x, a.y, x, y)
	step = min(n, d)
	if step == d {
		a.x = x
		a.y = y
	} else if d == 0 {
		a.x += (a.side != 0 ? -1 : 1) * step
	} else {
		a.x += (x - a.x) / d * step
		a.y += (y - a.y) / d * step
	}
	return step
}

displace :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, n: f64) {
	displaceXY(w, a, b.x, b.y, n)
}

travel :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, n: f64) {
	travelGains(w, a, abs(displaceXY(w, a, b.x, b.y, n)))
}

travelXY :: proc "contextless" (w: ^World, a: ^Actor, x: f64, y: f64, n: f64) {
	travelGains(w, a, abs(displaceXY(w, a, x, y, n)))
}

faceX :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor) -> f64 {
	d: f64
	d = gap(w, a, b)
	return d != 0 ? (b.x - a.x) / d : (a.side != 0 ? -1 : 1)
}

faceY :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor) -> f64 {
	d: f64
	d = gap(w, a, b)
	return d != 0 ? (b.y - a.y) / d : 0
}

path :: proc "contextless" (w: ^World, x: f64, y: f64, dx: f64, dy: f64, b: ^Actor, lo: f64, hi: f64, width: f64) -> bool {
	alongValue: f64
	alongValue = (b.x - x) * dx + (b.y - y) * dy
	return alongValue >= lo - f64(1e-08) && alongValue <= hi + f64(1e-08) && abs((b.x - x) * dy - (b.y - y) * dx) <= width
}

fraction :: proc "contextless" (w: ^World, a: ^Actor) -> f64 {
	return a.hp / a.maxHp
}

bonusHealth :: proc "contextless" (w: ^World, a: ^Actor) -> f64 {
	return max(0, a.maxHp - a.baseHealth)
}

physical :: proc "contextless" (w: ^World, a: ^Actor) -> f64 {
	return a.ad * (1 + a.buffPower + a.linkPower) + a.itemPower + a.heroPower + a.ortusPower + blessPower(w, a, PHYSICAL) + a.anthem + a.mosh
}

bonusPower :: proc "contextless" (w: ^World, a: ^Actor) -> f64 {
	return max(0, physical(w, a) - a.basePower)
}

magic :: proc "contextless" (w: ^World, a: ^Actor) -> f64 {
	return a.ap * (1 + a.linkPower) + a.itemMagic + a.heroMagic + a.obeliskPower + blessPower(w, a, MAGICAL)
}

// The JS profile already includes the initial value of every scaling term.
// Only apply changes since projection. Recomputing a row from its base
// would both lose static modifiers and change floating-point rounding.
amount :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, j: f64) -> f64 {
	i, k, result, x, z: f64
	result = a.raw[int(j)]
	for i = 4 * j; i < 4 * j + a.termCount[int(j)]; i += 1 {
		k = a.termField[int(i)]
		z = a.termIn[int(i)]
		x = 0
		if k == term_power {
			x = z + blessPower(w, a, PHYSICAL) + a.ad * (a.buffPower + a.linkPower)
			x += a.heroPower
			x += a.ortusPower + a.itemPower + a.mosh + a.anthem
		} else if k == term_magicalPower {
			x = z + a.heroMagic + a.obeliskPower + a.itemMagic + blessPower(w, a, MAGICAL) + a.ap * a.linkPower
		} else if k == term_health {
			x = a.maxHp
		} else if k == term_bonusHealth {
			x = bonusHealth(w, a)
		} else if k == term_missingHealth {
			x = a.maxHp - a.hp
		} else if k == term_targetHealth {
			x = b.maxHp
		} else if k == term_targetCurrentHealth {
			x = b.hp
		} else if k == term_targetMissingHealth {
			x = b.maxHp - b.hp
		} else if k == term_bonusAttackSpeed {
			x = z + a.fluxSpeed
		}
		result += (x - z) * a.termRate[int(i)] / 100
	}
	return max(0, result * a.factor[int(j)])
}

row :: proc "contextless" (w: ^World, a: ^Actor, s: f64, i: f64 = 0) -> f64 {
	return a.row[int(s * 4 + i)]
}

spellAmount :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, s: f64, i: f64 = 0) -> f64 {
	return amount(w, a, b, row(w, a, s, i))
}

spellValue :: proc "contextless" (w: ^World, a: ^Actor, s: f64, i: f64 = 0) -> f64 {
	return a.value[int(row(w, a, s, i))]
}

basicHit :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor) -> f64 {
	n, x: f64
	if a.hero == id_eden {
		n = a.melee == 0 ? 0 : (f64(i64(a.shots - a.edenMeleeStart) % i64(5)) == 0 ? 5 : 4)
		return amount(w, a, b, a.basicRow[int(n)])
	}
	if a.hero == id_steel {
		return amount(w, a, b, a.basicRow[int(f64(i64(a.shots) % i64(2)) == 0 ? 1 : 0)])
	}
	x = amount(w, a, b, a.basicRow[0])
	if a.hero == id_twinblast {
		return x * 2
	}
	if a.hero == id_lt_belica {
		return x * 3
	}
	return x
}

critPoints :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	n: f64
	if a.minor_cursed_corrupted != 0 {
		return 0
	}
	n = a.crit + (a.stackUntil > t ? a.plasma * 4 : 0)
	return a.melee != 0 && a.has_onixian_quiver != 0 ? n * f64(1.25) : n
}

chance :: proc "contextless" (w: ^World, a: ^Actor, t: f64) -> f64 {
	return min(1, max(0, critPoints(w, a, t) / 100))
}

critSpell :: proc "contextless" (w: ^World, a: ^Actor, t: f64, s: f64) -> f64 {
	c: f64
	if a.critSpell[int(s)] != 0 {
		c = chance(w, a, t)
		if c > 0 && rand(w) < c {
			return a.critSpell[int(s)]
		}
	}
	return 1
}

drain :: proc "contextless" (w: ^World, a: ^Actor, kind: f64, slot: f64, t: f64) -> f64 {
	life, v: f64
	life = (slot == BASIC || a.hero == id_kira && (slot == ULTIMATE || slot == ALTERNATE) || a.hero == id_scarlett && slot == ALTERNATE ? 1.0 : 0.0)
	v = a.vamp + (a.howlUntil > t ? a.howlVamp : 0) + (a.shellsUntil > t ? f64(1.5) * a.shells : 0) + a.buffVamp
	v += life != 0 ? blessLife(w, a, t) : 0
	v += kind == MAGICAL ? a.magicLife + a.buffMagicLife : 0
	return v / 100 + marrowRatio(w, a, slot, t) + (a.hero == id_eden && a.melee != 0 ? f64(0.02) + f64(0.04) * a.rank[SECONDARY] : 0)
}

slow :: proc "contextless" (w: ^World, a: ^Actor, t: f64, amountValue: f64, duration: f64) {
	if !(immune(w, a, t)) && a.slowImmune == 0 {
		a.slow = amountValue
		a.slowDuration = 0
		a.slowUntil = t + duration
	}
}

itemSlow :: proc "contextless" (w: ^World, a: ^Actor, t: f64, amountValue: f64, duration: f64) {
	if !(immune(w, a, t)) && !(a.slowUntil > t && a.slow > amountValue) {
		a.slow = amountValue
		a.slowDuration = 0
		a.slowUntil = t + duration
	}
}

speed :: proc "contextless" (w: ^World, a: ^Actor, t: f64, amountValue: f64, duration: f64) {
	a.stride = amountValue
	a.strideUntil = t + duration
}

potion :: proc "contextless" (w: ^World, a: ^Actor, t: f64) {
	if a.hp <= 0 {
		return
	}
	if t >= a.potionUntil {
		if a.potion == 0 || a.ccUntil > t || a.silenceUntil > t || a.stasis != 0 || a.maxHp - a.hp < 115 {
			return
		}
		a.potion -= 1
		a.potionUntil = t + 15
	}
	heal(w, a, 230 * (min(STEP, a.potionUntil - t) / 15), t)
}
