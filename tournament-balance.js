import { simulationVersion } from './tournament-version.js'

// Keep unknown balance fields by default. Some scaling labels are identifiers
// used by combat rules, so only discard known display and source fields.
const metadata = new Set(['image', 'name', 'hint', 'text', 'note', 'url', 'source', 'stackLabel'])

function gameplay(db) {
  return {
    ...db,
    form: undefined,
    abilities: undefined, // The spell catalogue is for display. Combat and scaling supply the rules.
    bat: undefined, // The simulation reads attack timers from heroStats.
    mobility: undefined,
    movement: db.movement && { ...db.movement, blink: undefined, common: undefined, effects: undefined },
    strategy: db.strategy && {
      ...db.strategy,
      starters: undefined,
      requirements: db.strategy.requirements?.map((row) => ({ ...row, trigger: undefined })),
    },
    crestPaths: db.crestPaths?.map((row) => ({ ...row, quest: undefined })),
    blessings: db.blessings && { ...db.blessings, stacks: undefined, patch: undefined },
    timings: db.timings && { ...db.timings, patches: undefined },
  }
}

export async function balanceKey(db, version = simulationVersion) {
  const snapshot = JSON.stringify([version, gameplay(db)], (key, value) => {
    if (value instanceof Map) return Array.from(value)
    if (typeof value === 'string' && metadata.has(key)) return undefined
    if (
      (key === 'sources' || key === 'also' || key === 'versions') &&
      value &&
      typeof value === 'object' &&
      Object.values(value).every((v) => typeof v === 'string')
    )
      return undefined
    return value
  })
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(snapshot))
  const digest = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  // Preserve the published rounds and browser checkpoints from 6e64a79.
  // The Soulstorm fix only affects duels that previously threw before scoring.
  if (
    digest === '70fcda46ee4959400f61695a7d5f63a5d01b047a5893d27b722443da135ce65b' ||
    digest === '3928b940e8cd715a5c0d04d0db0a885a86bc88ba90d6aecfbbea6d523c9947a2'
  )
    return 'b11dff693be23b134a29363b17e7db970e25017e65cc9febe22bf6bb2549705f'
  return digest
}
