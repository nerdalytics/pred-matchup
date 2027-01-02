package duels

// Keep hero dispatch separate from generic spell resolution. Return
// false for a generic cast and true when this kit handled the action.
// A missing dispatch sets a fault so the host can retry the whole pair.

heroCast :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, c: f64, s: f64, slot: f64, gem: f64, certain: f64) -> bool {
	h: f64
	h = a.hero
	if (h == id_eden || h == id_murdock || h == id_grim_exe) {
		return false
	}
	if h == id_wukong {
		return wukong(w, a, b, t, c, s, slot)
	}
	if h == id_adele {
		return adele(w, a, b, t, c, s)
	}
	if h == id_akeron {
		return akeron(w, a, b, t, c, s)
	}
	if h == id_argus {
		return argus(w, a, b, t, c, s)
	}
	if (h == id_bayle || h == id_boris) {
		return brutes(w, a, b, t, c, s)
	}
	if h == id_countess {
		return countess(w, a, b, t, c, s)
	}
	if h == id_crunch {
		return crunch(w, a, b, t, c, s)
	}
	if h == id_drongo {
		return drongo(w, a, b, t, c, s)
	}
	if h == id_faith {
		return faith(w, a, b, t, c, s)
	}
	if h == id_feng_mao {
		return feng(w, a, b, t, c, s)
	}
	if h == id_gadget {
		return gadget(w, a, b, t, c, s)
	}
	if h == id_gideon {
		return gideon(w, a, b, t, c, s)
	}
	if h == id_greystone {
		return greystone(w, a, b, t, c, s)
	}
	if h == id_iggy_scorch {
		return iggy(w, a, b, t, c, s)
	}
	if h == id_steel {
		return steel(w, a, b, t, c, s)
	}
	if h == id_grux {
		return grux(w, a, b, t, c, s)
	}
	if h == id_ikra {
		return ikra(w, a, b, t, c, s)
	}
	if h == id_kaelen {
		return kaelen(w, a, b, t, c, s)
	}
	if h == id_kallari {
		return kallari(w, a, b, t, c, s)
	}
	if h == id_kira {
		return kira(w, a, b, t, c, s)
	}
	if h == id_kwang {
		return kwang(w, a, b, t, c, s)
	}
	if h == id_legion {
		return legion(w, a, b, t, c, s)
	}
	if h == id_lt_belica {
		return belica(w, a, b, t, c, s)
	}
	if h == id_neon {
		return neon(w, a, b, t, c, s)
	}
	if h == id_rampage {
		return rampage(w, a, b, t, c, s)
	}
	if h == id_renna {
		return renna(w, a, b, t, c, s)
	}
	if h == id_revenant {
		return revenant(w, a, b, t, c, s)
	}
	if h == id_riktor {
		return riktor(w, a, b, t, c, s)
	}
	if h == id_scarlett {
		return scarlett(w, a, b, t, c, s)
	}
	if h == id_serath {
		return serath(w, a, b, t, c, s)
	}
	if h == id_sevarog {
		return sevarog(w, a, b, t, c, s)
	}
	if h == id_shinbi {
		return shinbi(w, a, b, t, c, s)
	}
	if h == id_sparrow {
		return sparrow(w, a, b, t, c, s)
	}
	if h == id_terra {
		return terra(w, a, b, t, c, s)
	}
	if h == id_the_fey {
		return fey(w, a, b, t, c, s)
	}
	if h == id_twinblast {
		return twinblast(w, a, b, t, c, s)
	}
	if h == id_valmont {
		return valmont(w, a, b, t, c, s)
	}
	if h == id_wraith {
		return wraith(w, a, b, t, c, s)
	}
	if h == id_yin {
		return yin(w, a, b, t, c, s)
	}
	if h == id_zarus {
		return zarus(w, a, b, t, c, s)
	}
	if h == id_zinx {
		return zinx(w, a, b, t, c, s)
	}
	if h == id_mourn {
		return mourn(w, a, b, t, c, s)
	}
	if h == id_muriel {
		return muriel(w, a, b, t, c, s)
	}
	if h == id_maco {
		return maco(w, a, b, t, c, s, gem)
	}
	if h == id_dekker {
		return dekker(w, a, b, t, c, s)
	}
	if h == id_narbash {
		return narbash(w, a, b, t, c, s)
	}
	if h == id_aurora {
		return aurora(w, a, b, t, c, s)
	}
	if h == id_howitzer {
		return howitzer(w, a, b, t, c, s)
	}
	if h == id_skylar {
		return skylar(w, a, b, t, c, s)
	}
	if h == id_phase {
		return phase(w, a, b, t, c, s)
	}
	if h == id_khaimera {
		return khaimera(w, a, b, t, c, s, certain)
	}
	if h == id_morigesh {
		return morigesh(w, a, b, t, c, s)
	}
	if h == id_yurei {
		return yurei(w, a, b, t, c, s)
	}
	w.fault = id_unknown_hero
	return false
}

event :: proc "contextless" (w: ^World, a: ^Actor, b: ^Actor, t: f64, j: f64, c: f64, s: f64, i: f64, tag: f64) -> bool {
	h: f64
	h = a.hero
	if tag == id_projectile {
		return advance(w, a, b, t, j, c, i)
	}
	if tag == id_aimed {
		if h == id_eden {
			a.channelUntil = t + (a.melee != 0 ? f64(2.4) : 1)
		}
		if living(w, b, t) {
			resolveSpell(w, a, b, t, c, a.v1[int(j)], 0, 0)
		}
		return true
	}
	if c == 0 {
		return heroEvent(w, a, b, t, j, tag)
	}
	if (h == id_adele || h == id_akeron || h == id_argus || h == id_bayle || h == id_boris ||
		h == id_countess || h == id_crunch || h == id_drongo || h == id_wukong) {
		return firstEvent(w, a, b, t, j, c, s, i, tag)
	}
	if (h == id_faith || h == id_feng_mao || h == id_gadget || h == id_gideon || h == id_greystone ||
		h == id_iggy_scorch) {
		return secondEvent(w, a, b, t, j, c, s, i, tag)
	}
	if (h == id_steel || h == id_grux || h == id_ikra || h == id_kaelen || h == id_kallari || h == id_kira ||
		h == id_kwang || h == id_legion || h == id_lt_belica) {
		return comboEvent(w, a, b, t, j, c, s, i, tag)
	}
	if (h == id_neon || h == id_rampage || h == id_renna || h == id_revenant || h == id_riktor ||
		h == id_scarlett || h == id_serath || h == id_sevarog || h == id_shinbi) {
		return comboMore(w, a, b, t, j, c, s, i, tag)
	}
	if (h == id_sparrow || h == id_terra || h == id_the_fey || h == id_twinblast || h == id_valmont ||
		h == id_wraith || h == id_yin || h == id_zarus) {
		return rotationEvent(w, a, b, t, j, c, s, i, tag)
	}
	if (h == id_zinx || h == id_mourn || h == id_muriel || h == id_maco || h == id_dekker) {
		return supportEvent(w, a, b, t, j, c, s, i, tag)
	}
	return customEvent(w, a, b, t, j, c, s, i, tag)
}
