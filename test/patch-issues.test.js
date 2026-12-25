import assert from 'node:assert/strict'
import test from 'node:test'
import { candidates, draft, publish } from '../scripts/patch-issues.mjs'
import { comparePage } from '../scripts/monitor.mjs'

const url = 'https://www.predecessorgame.com/en-US/news/patch-notes/Patch_1.20'
const revision = 'a'.repeat(64)
const update = { url, revision, status: 'changed' }
const report = { newUrls: [], articles: [update] }
const env = { token: 'test', runId: '48' }
const owner = { login: 'github-actions[bot]' }
function server(issues = []) {
  const writes = []
  const request = async (target, options) => {
    assert.equal(options.redirect, 'error')
    assert.equal(options.headers.authorization, 'Bearer test')
    const endpoint = new URL(target)
    assert.equal(endpoint.origin, 'https://api.github.com')
    assert.equal(endpoint.pathname, '/repos/nerdalytics/pred-matchup/issues')
    if (options.method === 'GET') {
      assert.equal(endpoint.searchParams.get('state'), 'all')
      const start = (Number(endpoint.searchParams.get('page')) - 1) * 100
      return Response.json(issues.slice(start, start + 100))
    }
    assert.equal(options.method, 'POST')
    const entry = { ...JSON.parse(options.body), user: owner, number: issues.length + 1, state: 'open' }
    writes.push(entry)
    issues.unshift(entry)
    return Response.json(entry)
  }
  return {
    writes,
    request,
    run: (input = report, dryRun = false) => publish({ ...env, request, report: input, dryRun }),
  }
}

test('new patches, bug-only hotfixes and corrected banners get review issues', async () => {
  const api = server()
  const hotfix = url.replace('Patch_1.20', 'bug-fixes')
  const html = (message) => `<html><h1>Hotfix</h1><p>${message}</p></html>`
  const prior = comparePage(html('Known issue'), { rows: [] })
  const current = comparePage(html('Mesmerized now lasts its full duration'), { rows: [] }, prior.fingerprint)
  const input = {
    newUrls: [url, url],
    articles: [
      { url: hotfix, ...current },
      { ...update, url: `${url}.1`, imagesEdited: true },
    ],
  }
  assert.equal((await api.run(input, true)).length, 3)
  assert.equal(api.writes.length, 0)
  assert.deepEqual(
    (await api.run(input)).map((a) => a.status),
    ['created', 'created', 'created'],
  )
  assert.match(api.writes[0].body, /new article/)
  assert.match(api.writes[1].body, /bug fixes/)
  assert.match(api.writes[2].body, /banner/)
  assert.deepEqual(
    (await api.run(input)).map((a) => a.status),
    ['tracked', 'tracked', 'tracked'],
  )
  assert.equal(api.writes.length, 3)
})

test('retain manual work, suppress duplicate runs and detect subsequent edits after closure', async () => {
  const api = server()
  await api.run()
  const original = api.writes[0]
  original.body += '\\nReviewer notes'
  const next = { articles: [{ ...update, revision: 'b'.repeat(64) }] }
  assert.equal((await api.run(next))[0].status, 'tracked')
  original.state = 'closed'
  assert.equal((await api.run())[0].status, 'tracked')
  assert.equal((await api.run(next))[0].status, 'created')
  assert.match(original.body, /Reviewer notes/)
  assert.equal(api.writes.length, 2)
})

test('find an owner-created review across pages and ignore unrelated issues and PRs', async () => {
  const body = draft(candidates(report)[0], '41').body
  const unrelated = { number: 1, body, user: { login: 'other' }, state: 'open' }
  const manual = { number: 8, body, user: { login: 'nerdalytics' }, state: 'open' }
  const api = server([...Array(99).fill(unrelated), { ...manual, pull_request: {}, number: 7 }, manual])
  assert.deepEqual(await api.run(), [{ status: 'tracked', number: 8 }])
  assert.equal(api.writes.length, 0)
})

test('failed requests, legacy gaps and unpublished changes cannot create issues', async () => {
  assert.deepEqual(
    candidates({
      articles: ['failed', 'skipped', 'review', 'matched', 'incomplete'].map((status) => ({ status, url })),
    }),
    [],
  )
  assert.equal(candidates({ articles: [{ url, status: 'no baseline' }] })[0].kind, 'new')
  for (const bad of [
    `${url}/../test`,
    'https://invalid.example/test',
    `${url}?x=1`,
    `${url}#ref`,
    `${url}\\n@name`,
    `${url}%20bad`,
  ]) {
    assert.throws(() => candidates({ newUrls: [bad], articles: [] }), /Invalid patch/)
  }
  assert.throws(() => candidates({ articles: [{ ...update, revision: 'fake' }] }), /Invalid patch/)
  assert.throws(() => draft(candidates(report)[0], 'no'), /run ID/)
  await assert.rejects(publish({ ...env, report, token: '' }), /token/)
  await assert.rejects(
    publish({ ...env, report, request: async () => new Response(null, { status: 403 }) }),
    /403/,
  )
  await assert.rejects(publish({ ...env, report, request: async () => Response.json({}) }), /Incomplete/)
  assert.deepEqual(await publish({ report: { articles: [] } }), [])
})
