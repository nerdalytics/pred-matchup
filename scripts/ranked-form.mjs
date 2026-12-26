import { writeFile, rename } from 'node:fs/promises'
import { resolve } from 'node:path'
import { readRates } from './pred-rates.mjs'
import heroes from '../data/heroes.json' with { type: 'json' }
import archive from '../data/archive.json' with { type: 'json' }

// The public GraphQL metadata identifies the releases in the public Ranked
// leaderboard. Do not query protected stats or send website credentials.
const query = 'query DraftPatches { version { id name } versions { id name } }'

export function deriveForm({ patches, rows }, asOf) {
  const values = {}
  for (const { id, win, pick, ban, matches } of rows) {
    if (matches < 100) continue
    const excess = ((win - 50) * matches) / (matches + 500)
    // An often-banned hero has fewer opportunities to be picked. Estimate
    // pick frequency when open. Dampen popularity so rare threats still count.
    const available = ban < 100 ? Math.min(1, pick / (100 - ban)) : 0
    values[id] = {
      win: Number((50 + excess).toFixed(2)),
      priority: Number((Math.max(0, excess) * Math.sqrt(available)).toFixed(4)),
    }
  }
  return { asOf, patches, heroes: values }
}

async function source(path, request, settings = {}) {
  const response = await request(`https://pred.gg/${path}`, {
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
    ...settings,
  })
  if (!response.ok) throw new Error(`pred.gg/${path} returned HTTP ${response.status}`)
  const date = Date.parse(response.headers.get('date'))
  if ((Number.isFinite(date) && Date.now() - date > 3600_000) || Number(response.headers.get('age')) > 3600) {
    throw new Error(`Stale response from pred.gg/${path}`)
  }
  return response
}

export async function collect(request = fetch, roster = heroes, latest = archive[0].version) {
  const [metadata, html] = await Promise.all([
    source('gql', request, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query }),
    }).then((r) => r.json()),
    source('heroes', request).then((r) => r.text()),
  ])
  if (metadata.errors?.length || !metadata.data?.version?.name)
    throw new Error('Missing pred.gg patch metadata')
  const board = readRates(
    html,
    metadata.data,
    roster.map((hero) => hero.id),
  )
  const current = board.patches.at(-1)
  if (current.localeCompare(latest, 'en', { numeric: true }) < 0)
    throw new Error('pred.gg is behind the patch archive')
  return deriveForm(board, new Date().toISOString())
}

if (import.meta.main) {
  const destination = resolve(process.argv[2] || 'data/ranked-form.json')
  const snapshot = await collect()
  await writeFile(`${destination}.tmp`, `${JSON.stringify(snapshot, null, 2)}\n`)
  await rename(`${destination}.tmp`, destination)
  console.log(
    `Pred.gg Ranked · ${snapshot.patches.join(' + ')} · ${Object.keys(snapshot.heroes).length} heroes · ${snapshot.asOf}`,
  )
}
