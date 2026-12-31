// Discover obsolete work with read-only permissions. The separate cancellation
// job receives only numeric run IDs, and checks main again before acting.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { db } from '../qa/fight-fixture.js'
import { balanceKey } from '../tournament-balance.js'
import { snapshotKey } from './tournament-pages.mjs'
import { rulesVersion } from './tournament-version.mjs'

const keyPattern = /^tournament-pages-v[1-9]\d*-[0-9a-f]{64}$/
const parent = 'endgame-parent-'

export function obsoleteTournaments(repo, head, key, exec = execFileSync) {
  if (!keyPattern.test(key) || !/^[0-9a-f]{40}$/.test(head)) throw new Error('Invalid tournament identity.')
  const read = (path) =>
    JSON.parse(exec('gh', ['api', `repos/${repo}/actions/${path}`], { encoding: 'utf8' }))
  // The workflow serializes generations, so there is at most one active scorer.
  const { workflow_runs } = read(
    'workflows/tournament.yml/runs?branch=main&event=workflow_dispatch&status=in_progress&per_page=100',
  )
  const obsolete = []
  for (const run of workflow_runs) {
    if (
      run.path !== '.github/workflows/tournament.yml' ||
      run.event !== 'workflow_dispatch' ||
      run.status !== 'in_progress' ||
      run.head_branch !== 'main' ||
      run.head_repository?.full_name !== repo ||
      !Number.isSafeInteger(run.id) ||
      run.id < 1 ||
      !/^[0-9a-f]{40}$/.test(run.head_sha) ||
      run.head_sha === head
    )
      continue
    // Use the actual field's identity, even after several page-only pushes.
    // Unknown, expired and conflicting metadata are never grounds to cancel.
    const { artifacts } = read(`runs/${run.id}/artifacts?per_page=100`)
    const keys = new Set(
      artifacts
        .filter((a) => a.expired === false && a.name?.startsWith(parent))
        .map((a) => a.name.slice(parent.length))
        .filter((value) => keyPattern.test(value)),
    )
    if (keys.size === 1 && !keys.has(key)) obsolete.push(run.id)
  }
  return obsolete
}

if (import.meta.main) {
  const balance = await balanceKey(db, rulesVersion(resolve(import.meta.dirname, '..')))
  const ids = obsoleteTournaments(process.env.GITHUB_REPOSITORY, process.env.GITHUB_SHA, snapshotKey(balance))
  console.log(`obsolete=${ids.join(' ')}`)
}
