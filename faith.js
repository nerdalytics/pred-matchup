import { refund } from './cooldowns.js'
import { log, value } from './hero-timing.js'

export const libellusCapacity = 2
export const libellusDuration = 5
export const libellusSeconds = 1

// Each cast has its own expiry. Assume one tome per connected basic,
// oldest first. A cast at capacity leaves both timers alone.
function liveTomes(a, t) {
  a.libellus ??= []
  while (a.libellus.length && a.libellus[0] <= t) a.libellus.shift()
  return a.libellus
}

export function storeTome(a, t) {
  const tomes = liveTomes(a, t)
  if (tomes.length < libellusCapacity) tomes.push(t + libellusDuration)
}

export function releaseTome(a, b, t, hit) {
  const tomes = liveTomes(a, t)
  if (!tomes.length) return
  tomes.shift()
  // The tome must reach a living hero. Damage shields still count as contact.
  if (!b.hp) return
  hit(a, b, value(a, b, 'Small tome'), 'magical', t)
  if (b.p.hero && refund(a, t, null, 0, libellusSeconds)) log(a, 'Libellus refunded cooldowns')
}
