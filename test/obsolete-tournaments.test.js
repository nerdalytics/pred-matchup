import assert from 'node:assert/strict'
import test from 'node:test'
import { obsoleteTournaments } from '../scripts/obsolete-tournaments.mjs'
import { snapshotKey } from '../scripts/tournament-pages.mjs'

const repo = 'nerdalytics/pred-matchup'
const head = 'a'.repeat(40)
const key = snapshotKey('1'.repeat(64))
const prior = snapshotKey('2'.repeat(64))
const parent = (id) => ({ name: `endgame-parent-${id}`, expired: false })
const active = {
  path: '.github/workflows/tournament.yml',
  event: 'workflow_dispatch',
  status: 'in_progress',
  head_branch: 'main',
  head_repository: { full_name: repo },
  head_sha: 'b'.repeat(40),
}

function inspect(runs, files) {
  const base = `repos/${repo}/actions`
  return obsoleteTournaments(repo, head, key, (cmd, args) => {
    assert.equal(cmd, 'gh')
    assert.equal(args[0], 'api')
    assert.equal(args.length, 2)
    if (
      args[1] ===
      `${base}/workflows/tournament.yml/runs?branch=main&event=workflow_dispatch&status=in_progress&per_page=100`
    )
      return JSON.stringify({ workflow_runs: runs })
    const run = runs.find(({ id }) => args[1] === `${base}/runs/${id}/artifacts?per_page=100`)
    assert.ok(run, args[1])
    return JSON.stringify({ artifacts: files(run.id) })
  })
}

test('retire a generation only when its parent identifies one different tournament', () => {
  const artifacts = [
    [parent(prior), { name: 'endgame-scoring', expired: false }],
    [parent(key)], // Different main commit, same rules and balance.
    [],
    [{ name: 'endgame-parent', expired: false }],
    [{ ...parent(prior), expired: true }],
    [parent(prior.slice(0, -1))],
    [parent(`${prior}-extra`)],
    [parent(prior), parent(key)],
    [parent(prior), parent(prior)],
  ]
  const runs = artifacts.map((_, i) => ({ ...active, id: i + 1 }))
  assert.deepEqual(
    inspect(runs, (id) => artifacts[id - 1]),
    [1, 9],
  )
})

test('skip current, unrelated or invalid runs before looking up their artifacts', () => {
  const runs = [
    { head_sha: head },
    { head_sha: 'bad' },
    { head_repository: { full_name: 'fork/pred-matchup' } },
    { head_repository: null },
    { head_branch: 'feature' },
    { event: 'pull_request' },
    { path: '.github/workflows/check.yml' },
    { status: 'completed' },
    { id: '42' },
    { id: 0 },
    { id: Number.MAX_SAFE_INTEGER + 1 },
  ].map((change, i) => ({ ...active, id: i + 1, ...change }))
  assert.deepEqual(
    inspect(runs, () => assert.fail('Unexpected artifact lookup')),
    [],
  )
})

test('report a failed artifact lookup without guessing which runs to cancel', () => {
  const gone = () => {
    throw new Error('HTTP 404')
  }
  assert.throws(() => inspect([{ ...active, id: 1 }], gone), /HTTP 404/)
})

test('reject an incomplete current identity before querying GitHub', () => {
  const unexpected = () => assert.fail('Unexpected GitHub request')
  assert.throws(() => obsoleteTournaments(repo, head, '', unexpected), /Invalid tournament identity/)
  assert.throws(() => obsoleteTournaments(repo, 'bad', key, unexpected), /Invalid tournament identity/)
})
