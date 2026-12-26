import { blocked } from './match.js'

const hour = 3600_000
const validPatch = /^\d+\.\d+(?:\.\d+)*(?:\+\d+)?$/

// A form snapshot can expire while a draft is open. Check it on each use.
export function currentForm(db, match, now = Date.now()) {
  const form = db.form
  if (match.mode !== 'Ranked' || !form) return
  const age = now - Date.parse(form.asOf)
  if (!(age >= -5 * 60_000 && age < 48 * hour)) return
  const patches = form.patches
  if (
    !Array.isArray(patches) ||
    !patches.length ||
    !patches.every((p) => typeof p === 'string' && validPatch.test(p))
  )
    return
  if (!form.heroes || typeof form.heroes !== 'object' || Array.isArray(form.heroes)) return
  const stats = Object.values(form.heroes)
  if (
    stats.length &&
    stats.every(
      (row) =>
        Number.isFinite(row?.win) &&
        row.win >= 0 &&
        row.win <= 100 &&
        Number.isFinite(row.priority) &&
        row.priority >= 0 &&
        row.priority <= 50,
    )
  )
    return form
}

export function winBonus(form, id) {
  const win = form?.heroes[id]?.win ?? 50
  return Math.max(-0.75, Math.min(0.75, (win - 50) * 0.2))
}

export function suggestedBans(db, match) {
  const form = currentForm(db, match)
  if (!form) return []
  const candidates = []
  for (const entry of db.heroes.values()) {
    const row = form.heroes[entry.id]
    if (!row || row.win <= 50 || !row.priority || blocked(match, entry.id, -1, true)) continue
    candidates.push({ entry, score: row.priority })
  }
  return candidates
    .sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name, 'en'))
    .slice(0, 5)
}

export async function fetchForm(request = fetch) {
  try {
    const response = await request('./data/ranked-form.json', {
      cache: 'no-cache',
      signal: AbortSignal.timeout(2500),
    })
    if (response.ok) return await response.json()
  } catch {
    // Network failures and invalid JSON leave the ordinary draft usable.
  }
}

export function rateLabel(form, id) {
  const win = form?.heroes[id]?.win
  return win == null ? '' : `${win.toFixed(1)}%`
}

export function rateBadge(form, id) {
  const label = rateLabel(form, id)
  return label ? `<span class="ranked-rate" aria-label="Adjusted win rate ${label}">${label}</span>` : ''
}

export function rateSource(form, bans = false) {
  if (!form) return ''
  const date = new Date(form.asOf).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
  return `<details class="ranked-info">
    <summary>Adjusted win rate · ${form.patches.join(' + ')} · ${date}</summary>
    <p><a class="ranked-source" href="https://pred.gg/heroes" target="_blank" rel="noopener noreferrer">Pred.gg ↗</a>
      · Ranked · All roles and ranks</p>
    <p>We pull smaller samples toward 50% and skip heroes below 100 matches.
      ${bans ? 'Bans favor heroes who win often and get picked when available.' : 'This is a hero average across matchups. Your picks also account for role fit and counters.'}</p>
  </details>`
}
