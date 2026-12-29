import { log } from './hero-timing.js'

// Hero combat values from Pact of the Devourer in 1.12. All damaging
// contacts refresh the same pulse stream, including item damage.
const gains = { basic: 5, primary: 0.5, secondary: 5, alternative: 15, ultimate: 2.5 }

export function awaken(a, t) {
  // The export gives a fixed ten seconds. Assume Hunger stays full for
  // that window, without extending it, and starts afresh afterwards.
  if (a.pact?.awakenedUntil > t) return
  a.pact = { hunger: 100, awakenedUntil: t + 10 }
  log(a, 'Pact of the Devourer · Awakened')
}

export function updatePact(a, t) {
  const pact = a.pact
  if (!pact) return
  if (pact.awakenedUntil) {
    if (pact.awakenedUntil <= t) a.pact = null
    return
  }
  // An incoming hit can resolve before this hero's own upkeep. Advance
  // the existing stream before refreshing it, at most once per deadline.
  while (pact.next <= t && pact.next <= pact.lastHit + 1.5) {
    if (++pact.hunger >= 100) {
      awaken(a, pact.next)
      if (a.pact.awakenedUntil <= t) a.pact = null
      return
    }
    pact.next += 0.5
  }
  const elapsed = t - Math.max(pact.updated, pact.lastHit + 3)
  if (elapsed > 0) {
    pact.hunger -= 3 * elapsed
    if (pact.hunger <= 0) a.pact = null
  }
  pact.updated = t
}

export function pactHit(a, t, slot, killed = false) {
  if (!a.hp) return
  updatePact(a, t)
  if (a.pact?.awakenedUntil > t) return
  // A Crushing Maw hero kill immediately awakens Akeron in the current
  // menu. Consume executions are handled separately from ordinary bites.
  if (slot === 'alternative' && killed) return awaken(a, t)
  a.pact ??= { hunger: 0, lastHit: t, next: t + 0.5 }
  const pact = a.pact
  if (t > pact.lastHit + 1.5) pact.next = t + 0.5
  pact.lastHit = pact.updated = t
  pact.hunger += slot === 'received' ? 0.5 : (gains[slot] ?? 0)
  if (pact.hunger >= 100) awaken(a, t)
}
