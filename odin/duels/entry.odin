package duels

import "base:intrinsics"

// One isolated workspace per worker. First come the summaries of the six
// duels in forecast and initiative order, followed by reusable scratch.
Summary :: struct {
	score, elimination: f64,
	first, second: [19]f64,
}
#assert(size_of(Summary) == 40 * size_of(f64))

Workspace :: struct {
	results: [6]Summary,
	a, b: Actor,
}

@(export)
layout_json :: proc "c" () -> [^]u8 { return raw_data(string(LAYOUT)) }

@(export)
layout_size :: proc "c" () -> u32 { return len(LAYOUT) }

@(export)
workspace_size :: proc "c" () -> u32 { return size_of(Workspace) }

@(export)
entrant_size :: proc "c" () -> u32 { return 3 * size_of(Profile) }

// Match the order of the single-actor team totals in fight.js. Team-only,
// rotation and tower counters remain zero on open ground.
summary :: proc "contextless" (a: ^Actor) -> [19]f64 {
	return {
		a.hp > 0 ? 1 : 0, 0, a.disabled, a.interrupted, a.longestCC,
		0, 0, 0, a.replicaShots, a.hp / a.maxHp,
		a.damage, a.healing, a.casts, a.shots, a.procs, a.activations,
		a.blinked, a.resets, a.refunds,
	}
}

reset :: proc "contextless" (a: ^Actor, p: ^Profile) {
	a.profile = p^
	intrinsics.mem_zero(rawptr(uintptr(a) + size_of(Profile)), CLEAR_BYTES)
}

// Callers choose physical seats lexically, just as tournament-engine.js
// does. Zero seconds selects Endgame's two exchanges with a recovery gap.
// Positive values select a single timed duel with the local tiebreaker.
@(export)
score_pair :: proc "c" (work: ^Workspace, a, b: ^[3]Profile, trial, seconds: u32) -> u32 {
	if seconds > 60 { return 0 }
	for pace in 0..<3 {
		seed := (trial * 3 + u32(pace) + 1) * u32(2654435761)
		for reverse in 0..<2 {
			reset(&work.a, &a[pace])
			reset(&work.b, &b[pace])
			work.b.side = 1
			world := World{
				seed = f64(seed),
				first = f64(reverse),
				reengage = seconds == 0 ? 1 : 0,
				end = seconds == 0 ? 20 : f64(seconds),
				limit = f64(seconds == 0 ? 50 : seconds) / STEP,
			}
			duel(&world, &work.a, &work.b)
			if world.fault != 0 { return 0 }
			work.results[pace*2 + reverse] = {
				world.score, world.eliminated, summary(&work.a), summary(&work.b),
			}
		}
	}
	return 1
}

floor :: proc "contextless" (n: f64) -> f64 {
	if n > 1e15 || n < -1e15 { return n }
	v := f64(i64(n))
	return v > n ? v-1 : v
}

ceil :: proc "contextless" (n: f64) -> f64 {
	if n > 1e15 || n < -1e15 { return n }
	v := f64(i64(n))
	return v < n ? v+1 : v
}
