// Process the current run's structured report. The write job installs no packages.
import { readFileSync } from 'node:fs'

const repository = 'nerdalytics/pred-matchup'
const github = `https://github.com/${repository}`
const endpoint = `https://api.github.com/repos/${repository}/issues`
const source =
  /^https:\/\/www\.predecessorgame\.com\/en-US\/news\/(?:patch-notes|announcements)\/([a-z0-9_][a-z0-9_.-]{0,170})$/i
const marker = (url) => `<!-- pred-matchup/patch ${url} -->`
const revisionTag = (value) => `<!-- pred-matchup/revision ${value} -->`
const managed = new Set(['github-actions[bot]', 'nerdalytics'])

export function candidates(report) {
  const found = new Map()
  function record(url, revision, kind) {
    const key = source.exec(url)?.[1]
    if (!key || key.includes('..') || !/^(?:new|[a-f0-9]{64})$/.test(revision))
      throw new Error('Invalid patch reference')
    found.set(url, { url, revision, key, kind })
  }
  for (const url of report.newUrls ?? []) record(url, 'new', 'new')
  for (const entry of report.articles) {
    if (entry.status === 'changed')
      record(entry.url, entry.revision, entry.imagesEdited ? 'banner' : 'edited')
    if (entry.status === 'no baseline') record(entry.url, 'new', 'new')
  }
  return [...found.values()]
}

export function draft(candidate, runId) {
  if (!/^\d+$/.test(runId)) throw new Error('Invalid run ID')
  const { url, revision, key, kind } = candidate
  const reason =
    kind === 'new'
      ? 'A new article appeared in the patch archive.'
      : kind === 'banner'
        ? 'A gameplay banner changed. Check that the values still belong to the same hero or item.'
        : 'An existing article changed. Check for corrections and embedded hotfixes, including changes to wording.'
  const title = `Review ${kind === 'new' ? 'new' : 'updated'} Predecessor patch notes · ${key.replace(/[_-]+/g, ' ')}`
  const body = [
    reason,
    '',
    `[Omeda article](${url}) · [Monitor report](${github}/actions/runs/${runId}) · [Update guide](${github}/blob/main/data/archive.md)`,
    '',
    '- [ ] Check the full article, including hotfixes, bug fixes, embedded tables and gameplay changes with no numeric delta.',
    '- [ ] Check new heroes, roles, abilities, scaling, equipment, crests, Eternals, blessings, augments and mode-specific rules.',
    '- [ ] Record sources, before and after values, missing data and conflicts. Keep unresolved values out of the calculator.',
    '- [ ] Test affected stats, item swaps and matchup advice. Run `npm run ci` and check the published site.',
    '',
    marker(url),
    revisionTag(revision),
  ].join('\n')
  return { title, body }
}

// Scan both open and closed issues. PRs and user-submitted copies of a marker
// cannot suppress a report. A closed report suppresses only that revision.
export async function publish({ report, token, runId, request = fetch, dryRun = false }) {
  const entries = candidates(report)
  if (!entries.length) return []
  if (!token) throw new Error('Missing GitHub token')
  const call = async (query = '', body) => {
    const response = await request(endpoint + query, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok) throw new Error(`GitHub Issues API returned ${response.status}`)
    return response.json()
  }
  const history = []
  for (let page = 1; ; page++) {
    const results = await call(`?state=all&per_page=100&page=${page}`)
    if (!Array.isArray(results)) throw new Error('Incomplete issue list')
    history.push(...results.filter((i) => !i.pull_request && managed.has(i.user?.login)))
    if (results.length < 100) break
  }
  const actions = []
  for (const entry of entries) {
    const same = history.filter((i) => i.body?.includes(marker(entry.url)))
    const existing =
      same.find((i) => i.state === 'open') ?? same.find((i) => i.body?.includes(revisionTag(entry.revision)))
    if (existing) actions.push({ status: 'tracked', number: existing.number })
    else if (dryRun) actions.push({ status: 'proposed', url: entry.url })
    else {
      const issue = await call('', draft(entry, runId))
      actions.push({ status: 'created', number: issue.number })
    }
  }
  return actions
}

if (import.meta.main) {
  const {
    GITHUB_TOKEN: token,
    GITHUB_RUN_ID: runId,
    GITHUB_REPOSITORY: repo,
    GITHUB_REF: ref,
    GITHUB_EVENT_NAME: event,
  } = process.env
  const dryRun = process.argv[2] === '--preview'
  if (
    repo !== repository ||
    (!dryRun &&
      (process.argv[2] !== '--publish' ||
        ref !== 'refs/heads/main' ||
        !['push', 'schedule', 'workflow_dispatch'].includes(event)))
  )
    throw new Error('Publishing requires a trusted main workflow')
  const report = JSON.parse(readFileSync('reports/monitor.json', 'utf8'))
  if (dryRun && report.articles[0]?.fingerprint) {
    // Exercise deduplication against the latest known article without posting.
    report.articles[0].status = 'changed'
  }
  const results = await publish({ report, token, runId, dryRun })
  console.log(`Patch reviews · ${results.length}`)
  for (const action of results) console.log(action.status, action.number ?? action.url)
}
