import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { certifiedBalance, duelSignature } from '../odin-duels.js'
import { balanceKey } from '../tournament-balance.js'
import { rulesVersion } from './tournament-version.mjs'

const root = resolve(import.meta.dirname, '..')

export function nativeHost(path = resolve(root, 'reports/odin/duels.node')) {
  const binding = createRequire(import.meta.url)(path)
  const layout = JSON.parse(binding.layout)
  if (layout.signature !== duelSignature) throw new Error('Rebuild native duels for this balance.')
  const workspace = new Float64Array(binding.workspaceBytes / 8)
  return {
    layout,
    slot: () => new Float64Array(3 * layout.length),
    run: (a, b, trial, seconds) => (binding.score(workspace, a, b, trial, seconds) ? workspace : undefined),
  }
}

export async function nativeScoring(db, path) {
  if (!path) return
  if ((await balanceKey(db, rulesVersion(root))) !== certifiedBalance) {
    console.warn('Using JavaScript until the new tournament rules have passed Odin replay.')
    return
  }
  const host = nativeHost(path)
  console.log('Native Odin duel worker ready. Checking scores against JavaScript.')
  return host
}
