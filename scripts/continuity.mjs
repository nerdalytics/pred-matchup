// Shared by the audit and the browser. Preserve original text in every finding.
const versionOrder = new Intl.Collator('en', { numeric: true })
const clean = (text) => String(text).toLowerCase().trim().replace(/\s+/g, ' ')

function metric(row) {
  let name = clean(row.stat)
    .replace(/ · conflicting entry \d+$/, '')
    .replace(/\bregeneration\b/g, 'regen')
    .replace(/\barmour\b/g, 'armor')
    .replace(/ · /g, ' ')
  if (
    ['basic', 'general'].includes(row.slot) &&
    /^(?:bat|bas(?:e|ic) attack timer?(?: \(bat\))?)(?: at levels 1-18)?$/.test(name)
  ) {
    return 'general:bat'
  }
  if (row.slot === 'general') {
    name = name
      .replace(
        /^base (?=(?:(?:health|mana)(?: regen)?|physical power|physical armor|magical armor|armor|attack speed)(?: growth)?$)/,
        '',
      )
      .replace(/^physical power per level$/, 'physical power growth')
  } else {
    if (name === 'cd') name = 'cooldown'
    if (name === 'base damage') name = 'damage'
    if (name === 'cost') {
      const resource = /\b(energy|health|mana)\b/i.exec([row.before, row.after].join(' '))
      name = `${resource ? clean(resource[1]) : 'mana'} cost`
    }
  }
  return `${row.slot}:${name}`
}

// Bare cooldowns use seconds. Attack speed is recorded in percentage points.
// Other values keep explicit units, even if the numeric portions agree.
function defaultUnit(key) {
  if (key === 'general:bat' || /(?:cooldown|duration)$/.test(key)) return 's'
  if (/(?:attack speed(?: growth)?| scaling)$/.test(key)) return '%'
  if (/(?:range|radius|distance)$/.test(key)) return 'u'
  if (key.endsWith(':mana cost')) return 'mana'
  if (key.endsWith(':energy cost')) return 'energy'
  return ''
}

function value(raw, key) {
  if (raw == null) return null
  const text = clean(raw).replace(/−/g, '-').replace(/×/g, 'x')
  const parts = text
    .split('/')
    .map((part) =>
      /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(%|s|seconds?|u|units?|x|mana|energy|°)?$/.exec(part.trim()),
    )
  if (parts.some((p) => !p)) return { text }
  // A single trailing unit in "10/15/20%" applies to the whole sequence.
  const suffix = parts.slice(0, -1).every((p) => !p[2]) && parts.at(-1)[2]
  const units = parts.map((p) =>
    (p[2] || suffix || defaultUnit(key)).replace(/^seconds?$/, 's').replace(/^units?$/, 'u'),
  )
  return { text, units, numbers: parts.map((p) => Number(p[1])) }
}

function difference(left, right) {
  if (!left || !right) return left === right ? null : 'New baseline'
  if (left.text === right.text) return null
  if (!left.numbers || !right.numbers) return 'Format changed'
  if (left.numbers.length !== right.numbers.length) return 'Rank count changed'
  if (left.units.some((u, i) => u !== right.units[i])) return 'Unit mismatch'
  return left.numbers.some((n, i) => n !== right.numbers[i]) ? 'Value mismatch' : null
}

function finding(previous, current, reason) {
  const { hero, slot, stat, version, before, after } = current
  const left = previous.end
  const right = previous.version === version || before == null ? current.end : current.start
  const ranks = []
  if (left?.numbers?.length > 1 && left.numbers.length === right?.numbers?.length) {
    left.numbers.forEach((v, i) => {
      if (v !== right.numbers[i] || left.units[i] !== right.units[i]) ranks.push(i + 1)
    })
  }
  return {
    hero,
    slot,
    stat,
    version,
    before,
    after,
    reason,
    ranks,
    ...(current.source && { source: current.source }),
    ...(previous.source && { previousSource: previous.source }),
    previousVersion: previous.version,
    previousSlot: previous.slot,
    previousStat: previous.stat,
    previousBefore: previous.before,
    previousAfter: previous.after,
  }
}

function inspectSeries(rows, issues) {
  let previous
  const byVersion = Map.groupBy(rows, (row) => row.version)
  for (const version of [...byVersion.keys()].sort(versionOrder.compare)) {
    const changes = []
    for (const row of byVersion.get(version)) {
      if (!changes.some((r) => !difference(r.start, row.start) && !difference(r.end, row.end)))
        changes.push(row)
    }
    for (const row of changes) {
      const oldSize = row.start?.numbers?.length
      const newSize = row.end?.numbers?.length
      // A single value can be shared by all ranks. Two unequal arrays need review.
      if (oldSize > 1 && newSize > 1 && oldSize !== newSize) {
        issues.push({
          ...finding({ ...row, end: row.start, after: row.before }, row, 'Unequal lists in one change'),
          withinRow: true,
        })
      }
    }
    const [first, ...rest] = changes
    if (previous && first.start) {
      const reason = difference(previous.end, first.start)
      if (reason) issues.push(finding(previous, first, reason))
    } else if (
      previous &&
      first.end &&
      first.end.text !== 'removed' &&
      previous.end?.text !== 'removed' &&
      difference(previous.end, first.end)
    ) {
      issues.push(finding(previous, first, 'New baseline'))
    }
    // Some articles include several successive changes, e.g. Gadget's armor
    // in 1.4. Do not select a winning value from a contradictory pair.
    let last = first
    let ambiguous = false
    for (const row of rest) {
      const sibling = changes.find((r) => !difference(r.start, row.start))
      if (sibling !== row || difference(last.end, row.start)) {
        ambiguous = true
        if (sibling !== row) issues.push(finding(sibling, row, 'Conflicting results'))
        else issues.push(finding(last, row, 'Ambiguous rows'))
      }
      last = row
    }
    previous = ambiguous ? undefined : last
  }
}

export function discontinuities(...histories) {
  const series = new Map()
  for (const { heroes } of histories) {
    for (const [hero, rows] of Object.entries(heroes)) {
      for (const row of rows) {
        const key = metric(row)
        const id = `${hero}:${key}`
        if (!series.has(id)) series.set(id, [])
        series.get(id).push({ ...row, hero, start: value(row.before, key), end: value(row.after, key) })
      }
    }
  }
  const issues = []
  for (const rows of series.values()) inspectSeries(rows, issues)
  return issues.sort(
    (a, b) =>
      versionOrder.compare(b.version, a.version) ||
      a.hero.localeCompare(b.hero, 'en') ||
      a.slot.localeCompare(b.slot, 'en') ||
      a.stat.localeCompare(b.stat, 'en'),
  )
}
