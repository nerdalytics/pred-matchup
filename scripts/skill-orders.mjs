// Reviewed, offline snapshot. Never request Pred.gg from a player's browser.
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { parse } from 'parse5'
import { attr, find, text } from './pred-rates.mjs'
import heroes from '../data/heroes.json' with { type: 'json' }
import abilities from '../data/abilities.json' with { type: 'json' }
import archive from '../data/archive.json' with { type: 'json' }
import { lanes } from '../lanes.js'
import { pointLimit } from '../skill-points.js'
import supplement from './skill-tabs.json' with { type: 'json' }

const patch = archive[0].version.split('.').slice(0, 2).join('.')
const skills = ['primary', 'secondary', 'alternative', 'ultimate']
const normalize = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const has = (node, name) => attr(node, 'class')?.split(/\s+/).includes(name)

// Each cell is a recommendation at that level. A displayed chart can
// add up to six or seven ranks for a five-rank ability. Preserve
// the most cells possible, breaking ties in favor of retaining earlier picks.
export function legalOrder(hero, chart) {
  const seen = new Map()
  function best(level, counts) {
    if (level > 18) return { order: '', score: 0 }
    const key = counts.join('')
    if (seen.has(key)) return seen.get(key)
    let winner
    for (const [i, skill] of skills.entries()) {
      if (counts[i] >= pointLimit(hero, skill, level)) continue
      const next = best(level + 1, counts.with(i, counts[i] + 1))
      const keep = skill[0] === chart[level - 1]
      const score = next.score + (keep ? 2 ** 18 + 2 ** (18 - level) : 0)
      if (!winner || score > winner.score) winner = { order: skill[0] + next.order, score }
    }
    seen.set(key, winner)
    return winner
  }
  return best(1, [0, 0, 0, 0]).order
}

// The public HTML includes the tab scores but renders only the first grid.
// The other grids were recorded by switching tabs in the public Ranked UI.
export function chooseOrder(hero, order, tabs, selected) {
  const [first, ...others] = tabs
  if (!first) throw new Error('No core statistics')
  const candidates = others.filter((t) => t.matches >= 50 && t.rate > first.rate)
  if (candidates.length && !selected) throw new Error(`Check the higher-rated tab for ${hero}`)
  if (
    selected &&
    (!candidates.length ||
      !tabs[selected.tab - 1] ||
      ![2, 3].includes(selected.tab) ||
      others.some((t, i) => i + 2 !== selected.tab && t.matches >= 50 && t.rate > selected.rate) ||
      !(selected.rate > first.rate && selected.rate <= 100) ||
      !Number.isInteger(selected.matches) ||
      selected.matches < 50 ||
      !/^[psau]{18}$/.test(selected.order))
  )
    throw new Error(`Review selected tab for ${hero}`)
  const pick = selected ?? { ...first, order, tab: 1 }
  const legal = legalOrder(hero, pick.order)
  return {
    order: pick.order,
    ...(legal === pick.order ? {} : { adjusted: legal }),
    tab: pick.tab,
    matches: pick.matches,
    rate: pick.rate,
  }
}

export function readOrder(html, hero, expected, selections = []) {
  const page = parse(html)
  const inputs = find(page, 'input')
  const role = lanes.find((r) =>
    inputs.some((n) => attr(n, 'name') === 'role' && attr(n, 'value') === r.toUpperCase()),
  )
  if (!inputs.some((n) => attr(n, 'value') === 'RANKED')) throw new Error('Different queue')
  if (!role || (expected && expected !== role)) throw new Error('Different role')
  if (!find(page, 'button').some((b) => text(b) === `Current Version (${patch})`))
    throw new Error('Different patch')
  const rows = find(page, 'div').filter((n) => has(n, 'skill-order-row'))
  if (!rows.length && expected && text(page).includes('No builds found')) return { role }
  const slots = new Set()
  const levels = Array(18).fill('')
  for (const row of rows) {
    const [image] = find(row, 'img')
    const name = image && attr(image, 'alt')
    const slot = skills.find((s) => name && normalize(abilities[hero][s].name) === normalize(name))
    if (!slot || slots.has(slot)) throw new Error(`${hero} · unexpected skill ${name}`)
    slots.add(slot)
    const cells = find(row, 'div').filter((n) => has(n, 'skill-upgrade'))
    if (cells.length !== 18) throw new Error('Incomplete row')
    for (const [i, cell] of cells.entries()) {
      if (!text(cell)) continue
      if (text(cell) !== String(i + 1) || levels[i]) throw new Error(`Invalid level ${i + 1}`)
      levels[i] = slot[0]
    }
  }
  if (slots.size !== skills.length || levels.includes('')) throw new Error('Incomplete order')
  const tabs = find(page, 'button')
    .filter((n) => attr(n, 'role') === 'tab')
    .map((n) => {
      const stats = text(n).match(/(\d+(?:\.\d+)?)%\s*([\d,]+) Match(?:es)?/)
      const rate = Number(stats?.[1])
      const matches = Number(stats?.[2].replaceAll(',', ''))
      if (!(rate >= 0 && rate <= 100 && matches > 0 && Number.isSafeInteger(matches)))
        throw new Error('Invalid core')
      return { rate, matches }
    })
  const selected = selections.find((s) => s.hero === hero && s.role === role)
  return { role, chart: chooseOrder(hero, levels.join(''), tabs, selected) }
}

async function retrieve(folder, hero, role) {
  const key = role?.toUpperCase()
  if (folder) return readFile(resolve(folder, key ? `${hero}/${key}.html` : `${hero}.html`), 'utf8')
  await pause(1000)
  const page = await fetch(`https://pred.gg/heroes/${hero}${key ? `?role=${key}` : ''}`, {
    signal: AbortSignal.timeout(30000),
    redirect: 'error',
  })
  if (!page.ok) throw new Error(`${hero} ${role} HTTP ${page.status}`)
  return page.text()
}

// Only the legal point sequence and role fallback affect combat. Keep the
// source data separate so refreshing sample sizes preserves tournament results.
export function renderOrders(entries) {
  const charts = []
  const sources = []
  for (const [id, { defaultRole, ...roles }] of Object.entries(entries)) {
    const chart = { defaultRole }
    const source = {}
    for (const [role, { order, adjusted, tab, matches, rate }] of Object.entries(roles)) {
      chart[role] = adjusted ?? order
      source[role] = { ...(adjusted ? { original: order } : {}), tab, matches, rate }
    }
    charts.push(`  ${JSON.stringify(id)}: ${JSON.stringify(chart)},`)
    sources.push(`  ${JSON.stringify(id)}: ${JSON.stringify(source)},`)
  }
  return {
    'leveling-charts.js': `// Generated by scripts/skill-orders.mjs. See data/skill-orders.md.
export const orders = {
${charts.join('\n')}
}
`,
    'leveling-sources.js': `// Generated by scripts/skill-orders.mjs. Rates describe item cores. See data/skill-orders.md.
export const patch = '${patch}'
export const sources = {
${sources.join('\n')}
}
`,
  }
}

if (import.meta.main) {
  if (supplement.patch !== patch) throw new Error('Review skill-tabs.json for this patch')
  const folder = process.argv[2]
  const entries = {}
  for (const { id } of heroes) {
    const { role: defaultRole, chart } = readOrder(
      await retrieve(folder, id),
      id,
      undefined,
      supplement.selections,
    )
    const entry = { defaultRole }
    for (const role of lanes) {
      const row =
        role === defaultRole
          ? chart
          : readOrder(await retrieve(folder, id, role), id, role, supplement.selections).chart
      if (row) entry[role] = row
    }
    entries[id] = entry
  }
  for (const [name, content] of Object.entries(renderOrders(entries)))
    await writeFile(new URL(`../${name}`, import.meta.url), content)
}
