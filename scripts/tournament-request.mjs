// Plan both before dispatch and after waiting for the tournament lock.
// A page-only push can reuse an earlier commit's results, but needs its own
// handoff because only a run on the current main can request a Pages refresh.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { endgameIndex } from '../published-endgame.js'
import { readIndex } from '../tournament-index.js'
import { db } from '../qa/fight-fixture.js'
import { balanceKey } from '../tournament-balance.js'
import { nextGeneration } from './tournament-pages.mjs'
import { rulesVersion } from './tournament-version.mjs'

const active = new Set(['requested', 'waiting', 'pending', 'queued', 'in_progress'])

function inFlight({ repo }, workflow, title, exec) {
  const path = `repos/${repo}/actions/workflows/${workflow}/runs`
  const query = 'branch=main&event=workflow_dispatch&per_page=100'
  const { workflow_runs } = JSON.parse(
    exec('gh', ['api', `${path}?${query}`], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }),
  )
  return workflow_runs.filter(
    (run) =>
      run.path === `.github/workflows/${workflow}` &&
      run.head_repository?.full_name === repo &&
      run.head_branch === 'main' &&
      /^[0-9a-f]{40}$/.test(run.head_sha) &&
      run.event === 'workflow_dispatch' &&
      run.display_title?.replace(/ · after #\d+$/, '') === title &&
      active.has(run.status),
  )
}

async function liveGeneration(balance, generation, read) {
  try {
    const url = new URL('https://nerdalytics.github.io/pred-matchup/data/tournament-results.json')
    url.searchParams.set('check', Date.now())
    const index = await readIndex(() => read(url, { signal: AbortSignal.timeout(10000) }))
    return endgameIndex(index) && index.balance === balance && index.generation === generation
  } catch {
    // When Pages cannot confirm publication, recover from the verified release.
    return false
  }
}

export async function planRequest(context, exec = execFileSync, read = fetch) {
  const { balance, requested, dispatch, head } = context
  // Once inside tournament.yml, the running workflow would match itself.
  const runs = dispatch ? inFlight(context, 'tournament.yml', `Endgame · ${requested}`, exec) : []
  if (runs.some((run) => run.head_sha === head))
    return { action: 'skip', reason: 'Generation already queued or scoring.' }

  const plan = nextGeneration(balance, requested, exec)
  if (!plan.ready) {
    // The title explains the handoff. Only a verified release can skip scoring.
    const after = runs.find((run) => run.status === 'in_progress')?.run_number
    if (Number.isSafeInteger(after) && after > 0)
      return { action: 'score', generation: plan.generation, after }
    return { action: 'score', generation: plan.generation }
  }

  const generation = plan.published
  if (generation === undefined) return { action: 'skip', reason: 'No matching generation to publish.' }
  const refreshes = inFlight(context, 'check.yml', `Attach Endgame generation ${generation}`, exec)
  if (refreshes.some((run) => run.head_sha === head))
    return { action: 'skip', reason: 'Snapshot refresh already queued or running.' }
  if (await liveGeneration(balance, generation, read))
    return { action: 'skip', reason: 'Generation already live on Pages.' }
  return { action: 'refresh', generation }
}

if (import.meta.main) {
  const balance = await balanceKey(db, rulesVersion(resolve(import.meta.dirname, '..')))
  const plan = await planRequest({
    balance,
    repo: process.env.GITHUB_REPOSITORY,
    head: process.env.GITHUB_SHA,
    requested: process.env.REQUESTED,
    dispatch: process.argv[2] === 'dispatch',
  })
  for (const [key, value] of Object.entries(plan)) console.log(`${key}=${value}`)
}
