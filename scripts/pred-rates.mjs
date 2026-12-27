import { parse } from 'parse5'

export const attr = (node, key) => node.attrs.find(({ name }) => name === key)?.value

export function find(root, tag) {
  const found = []
  const stack = [root]
  while (stack.length) {
    const node = stack.pop()
    if (node.nodeName === 'script' || node.nodeName === 'style') continue
    if (node.nodeName === tag) found.push(node)
    if (node.childNodes) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i])
    }
  }
  return found
}

export const text = (node) =>
  find(node, '#text')
    .map(({ value }) => value)
    .join('')
    .trim()

// The "Current Version" control groups several releases under one display name.
// Only report the IDs actually selected, resolving them against /gql metadata.
function scope(page, { version, versions }) {
  const filters = find(page, 'input').filter((node) => attr(node, 'type') === 'hidden')
  const [patch, mode, ranks, role, minimum] = filters
  if (
    filters.length !== 5 ||
    attr(mode, 'value') !== 'RANKED' ||
    attr(role, 'name') !== 'role' ||
    [ranks, role, minimum].some((node) => attr(node, 'value') !== '') ||
    text(mode.parentNode) !== 'Ranked' ||
    text(ranks.parentNode) !== 'All Ranks' ||
    text(minimum.parentNode) !== 'No minimum matches'
  ) {
    throw new Error('Expected Ranked across all ranks and roles with no minimum matches')
  }
  const label = /^Current Version \(([\d.+]+)\)$/.exec(text(patch.parentNode))?.[1]
  const ids = attr(patch, 'value')?.split(',') ?? []
  const family = (name) => /^(\d+\.\d+)(?:\.\d+)*(?:\+\d+)?$/.exec(name)?.[1]
  const branch = family(label)
  const patches = ids
    .sort((a, b) => a - b)
    .map((id) => {
      const matches = versions.filter((release) => String(release.id) === id)
      if (!/^\d+$/.test(id) || matches.length !== 1 || !branch || family(matches[0].name) !== branch) {
        throw new Error('Unrecognized or mixed leaderboard patches')
      }
      return matches[0].name
    })
  if (
    new Set(patches).size !== patches.length ||
    !patches.includes(label) ||
    ids.at(-1) !== String(version.id) ||
    patches.at(-1) !== version.name
  ) {
    throw new Error('Leaderboard patches do not match the current pred.gg version')
  }
  return patches
}

function percentage(value, id) {
  const number = Number(value.slice(0, -1))
  if (!/^\d{1,3}(?:\.\d{1,2})?%$/.test(value) || number > 100) {
    throw new Error(`Invalid percentage for ${id}`)
  }
  return number
}

export function readRates(html, metadata, heroIds) {
  const page = parse(html)
  const patches = scope(page, metadata)
  const tables = find(page, 'table')
  if (tables.length !== 1) throw new Error('Expected one hero leaderboard')
  const [header, ...body] = find(tables[0], 'tr')
  const columns = header ? find(header, 'th').map(text) : []
  for (const name of ['Hero', 'Winrate', 'Pickrate', 'Banrate', 'Matches']) {
    if (!columns.includes(name) || columns.indexOf(name) !== columns.lastIndexOf(name)) {
      throw new Error(`Expected one ${name} column`)
    }
  }

  const roster = new Set(heroIds)
  const seen = new Set()
  const rows = []
  for (const row of body) {
    const cells = find(row, 'td')
    if (cells.length !== columns.length) throw new Error('Incomplete leaderboard row')
    const cell = (name) => cells[columns.indexOf(name)]
    const links = find(cell('Hero'), 'a')
    const id = links.length === 1 && /^\/heroes\/([a-z0-9-]+)$/.exec(attr(links[0], 'href'))?.[1]
    if (!id || seen.has(id)) throw new Error('Missing or duplicate hero link')
    seen.add(id)
    const count = text(cell('Matches'))
    const matches = Number(count)
    if (!/^[1-9]\d*$/.test(count) || !Number.isSafeInteger(matches)) {
      throw new Error(`Invalid match count for ${id}`)
    }
    const win = percentage(text(cell('Winrate')), id)
    const pick = percentage(text(cell('Pickrate')), id)
    const ban = percentage(text(cell('Banrate')), id)
    if (roster.has(id)) rows.push({ id, win, pick, ban, matches })
  }
  // Allow small differences for newly released or temporarily disabled heroes.
  if (!rows.length || rows.length < Math.max(roster.size, seen.size) * 0.9) {
    throw new Error(`Insufficient hero coverage (${rows.length} of ${roster.size})`)
  }
  return { patches, rows }
}
