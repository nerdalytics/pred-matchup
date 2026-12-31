import assert from 'node:assert/strict'
import test from 'node:test'
import { generationLabel, snapshotKey } from '../scripts/tournament-pages.mjs'
import { planRequest } from '../scripts/tournament-request.mjs'

const balance = 'a'.repeat(64)
const repo = 'nerdalytics/pred-matchup'
const head = 'b'.repeat(40)
const request = { balance, repo, head, requested: generationLabel(0), dispatch: true }
const active = {
  head_branch: 'main',
  head_sha: head,
  head_repository: { full_name: repo },
  path: '.github/workflows/tournament.yml',
  event: 'workflow_dispatch',
  display_title: 'Endgame · Initial field (generation 0)',
  status: 'in_progress',
}
const refresh = {
  ...active,
  path: '.github/workflows/check.yml',
  display_title: 'Attach Endgame generation 0',
}
const live = {
  mode: 'endgame',
  version: 4,
  balance,
  generation: 0,
  target: 200,
  seconds: 20,
  files: { all: 'c'.repeat(64) },
}

function github({ runs = [], published, lookups = [] } = {}) {
  const tag = `${snapshotKey(balance)}-g${published}`
  return (cmd, args) => {
    assert.equal(cmd, 'gh')
    assert.equal(args[0], 'api')
    if (args[1] === '--paginate') {
      lookups.push('tags')
      return published === undefined ? '' : `refs/tags/${tag}`
    }
    if (args[1] === '--include') {
      assert.ok(args.at(-1).endsWith(`/tags/${tag}`))
      const assets = ['tournament-pages.json.gz', 'endgame.json'].map((name) => ({
        name,
        state: 'uploaded',
        size: 10,
        digest: `sha256:${balance}`,
      }))
      return `HTTP/2 200 OK\n\n${JSON.stringify({ tag_name: tag, draft: false, assets })}`
    }
    const url = new URL(args[1], 'https://api.github.com/')
    assert.equal(url.searchParams.get('branch'), 'main')
    assert.equal(url.searchParams.get('event'), 'workflow_dispatch')
    const workflow = url.pathname.split('/').at(-2)
    assert.equal(url.pathname, `/repos/${repo}/actions/workflows/${workflow}/runs`)
    lookups.push(workflow)
    return JSON.stringify({ workflow_runs: runs })
  }
}

test('overlapping deployments skip an active or pending request for the same generation', async () => {
  for (const status of ['requested', 'waiting', 'pending', 'queued', 'in_progress']) {
    const lookups = []
    const result = await planRequest(request, github({ runs: [{ ...active, status }], lookups }))
    assert.equal(result.action, 'skip', status)
    assert.deepEqual(lookups, ['tournament.yml'])
  }
})

test('a new main commit identifies the previous scorer and queues only one handoff', async () => {
  const prior = { ...active, head_sha: 'd'.repeat(40), run_number: 27 }
  const queued = { ...active, status: 'pending', display_title: `${active.display_title} · after #27` }
  assert.deepEqual(await planRequest(request, github({ runs: [prior] })), {
    action: 'score',
    generation: 0,
    after: 27,
  })
  assert.equal((await planRequest(request, github({ runs: [prior, queued] }))).action, 'skip')
})

test('failed or cancelled work and unrelated requests do not block recovery', async () => {
  const runs = [
    { status: 'completed', conclusion: 'failure' },
    { status: 'completed', conclusion: 'cancelled' },
    { status: 'completed', conclusion: 'success' },
    { head_sha: 'd'.repeat(40) },
    { head_branch: 'feature' },
    { path: refresh.path },
    { head_repository: null },
    { head_repository: { full_name: 'fork/pred-matchup' } },
    { event: 'push' },
    { display_title: 'Endgame · Generation 1 of 200' },
  ].map((change) => ({ ...active, ...change }))
  assert.deepEqual(await planRequest(request, github({ runs })), { action: 'score', generation: 0 })
  const next = { ...request, requested: generationLabel(1) }
  assert.deepEqual(await planRequest(next, github({ runs: [active], published: 0 })), {
    action: 'score',
    generation: 1,
  })
})

test('after queuing, recheck releases without counting the running workflow itself', async () => {
  const queued = { ...request, dispatch: false }
  const lookups = []
  assert.deepEqual(await planRequest(queued, github({ runs: [active], lookups })), {
    action: 'score',
    generation: 0,
  })
  assert.deepEqual(lookups, ['tags'])
  assert.deepEqual(await planRequest({ ...queued, requested: '' }, github({ published: 0 })), {
    action: 'score',
    generation: 1,
  })
  assert.equal((await planRequest({ ...queued, requested: 'invalid' }, github())).action, 'skip')
})

test('published generations need no second deployment when live or being attached', async () => {
  for (const dispatch of [true, false]) {
    const context = { ...request, dispatch }
    const plan = await planRequest(context, github({ published: 0 }), async () => Response.json(live))
    assert.equal(plan.action, 'skip')
    const pending = github({ published: 0, runs: [{ ...refresh, status: 'pending' }] })
    assert.equal(
      (await planRequest(context, pending, async () => new Response(null, { status: 404 }))).action,
      'skip',
    )
  }
})

test('a compatible release that finished on a previous commit can still reach Pages without rescoring', async () => {
  const runs = [
    { ...refresh, head_sha: 'e'.repeat(40) },
    { ...refresh, status: 'completed', conclusion: 'failure' },
    { ...refresh, display_title: 'Attach Endgame generation 1' },
  ]
  for (const read of [
    async () => Response.json({ ...live, balance: 'd'.repeat(64) }),
    async () => Response.json({ ...live, generation: 1 }),
    async () => Response.json({ ...live, files: {} }),
    async () => new Response(null, { status: 404 }),
    async () => {
      throw new Error('offline')
    },
    async () => new Response('invalid'),
  ]) {
    assert.deepEqual(await planRequest(request, github({ published: 0, runs }), read), {
      action: 'refresh',
      generation: 0,
    })
  }
})

test('an Actions API error does not dispatch speculative work', async () => {
  await assert.rejects(
    planRequest(request, () => {
      throw new Error('unavailable')
    }),
    /unavailable/,
  )
})
