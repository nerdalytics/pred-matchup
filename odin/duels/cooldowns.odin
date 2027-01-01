package duels

spendCharge :: proc "contextless" (w: ^World, a: ^Actor, t: f64, slot: f64, lockout: f64 = 0) {
	prev: f64
	a.chargeSlot = slot + 1
	prev = a.chargeFirst > t ? a.chargeFirst : a.chargeSecond
	if prev > t {
		a.chargeSecond = max(prev, a.cd[int(slot)])
		a.chargeFirst = min(prev, a.cd[int(slot)])
		a.cd[int(slot)] = a.chargeFirst
	} else {
		a.chargeFirst = a.cd[int(slot)]
		a.chargeSecond = 0
		a.cd[int(slot)] = t + lockout
	}
}

reduced :: proc "contextless" (w: ^World, t: f64, d: f64, f: f64, flat: f64) -> f64 {
	return d > t && d < infinity() ? max(t, d - flat - f * (d - t)) : d
}

refundSlot :: proc "contextless" (w: ^World, a: ^Actor, t: f64, slot: f64, f: f64, flat: f64 = 0) -> bool {
	d, n, restock: f64
	if a.chargeSlot == slot + 1 {
		d = a.chargeFirst
		if d > t {
			a.chargeFirst = reduced(w, t, d, f, flat)
			if a.chargeSecond != 0 {
				a.cd[int(slot)] = a.chargeFirst
			}
			return a.chargeFirst != d
		}
		d = a.chargeSecond
		if d > t {
			a.chargeSecond = reduced(w, t, d, f, flat)
			return a.chargeSecond != d
		}
		return false
	}
	if slot == ALTERNATE && a.shredder != 0 {
		return false
	}
	restock = (slot == ALTERNATE && a.restock > t ? 1.0 : 0.0)
	d = restock != 0 ? a.restock : a.cd[int(slot)]
	n = reduced(w, t, d, f, flat)
	if n == d {
		return false
	}
	if restock != 0 {
		a.restock = n
	}
	if a.cd[int(slot)] > t {
		a.cd[int(slot)] = n
	}
	return true
}

refund :: proc "contextless" (w: ^World, a: ^Actor, t: f64, f: f64, flat: f64 = 0, skip: f64 = -1) -> bool {
	changed, i, slot: f64
	changed = 0
	for i = 0; i < 3; i += 1 {
		slot = i == 0 ? PRIMARY : (i == 1 ? SECONDARY : ALTERNATE)
		if slot != skip && refundSlot(w, a, t, slot, f, flat) {
			changed = 1
		}
	}
	return changed != 0
}

refundSkill :: proc "contextless" (w: ^World, a: ^Actor, slot: f64, t: f64, f: f64) {
	if a.cd[int(slot)] > t {
		a.cd[int(slot)] -= (a.cd[int(slot)] - t) * f
	}
}

pauseCooldowns :: proc "contextless" (w: ^World, a: ^Actor, t: f64, blockedValue: f64) {
	i: f64
	for i = 0; i < 4; i += 1 {
		if a.chargeSlot != i + 1 && !(i == ALTERNATE && a.shredder != 0) && a.cd[int(i)] > t {
			a.cd[int(i)] += blockedValue
		}
		if a.reserve[int(i)] > t {
			a.reserve[int(i)] += blockedValue
		}
	}
	if a.restock > t {
		a.restock += blockedValue
	}
	if a.chargeSlot != 0 {
		if a.chargeFirst > t {
			a.chargeFirst += blockedValue
		}
		if a.chargeSecond > t {
			a.chargeSecond += blockedValue
		}
		if a.chargeSecond != 0 && a.chargeFirst > t {
			a.cd[int(a.chargeSlot - 1)] = a.chargeFirst
		}
	}
}
