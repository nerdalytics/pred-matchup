// An observation is a numeric mention, not necessarily a change to game balance.
// Preserve sequence and units, including rank arrays, without storing article prose.
export function numericTokens(text) {
  return (
    text
      .replace(/(\d),(?=\d{3}(?:[xsgu]\b|\b))/g, '$1')
      .match(/\d+(?:\.\d+)?(?:%|[sxug]\b)?/gi)
      ?.map((t) => t.toLowerCase()) ?? []
  )
}

const lower = (s) =>
  s
    .toLowerCase()
    .replaceAll('’', "'")
    .replaceAll(/[^a-z0-9]/g, '')
const categories = [
  [/^.*(?:augment|talent)s?\b/i, 'Augment'],
  [/\b(?:items?|crests?|tier [123]|consumables?)\b/i, 'Equipment'],
  [/\b(?:eternals?|blessings?)\b/i, 'Eternal'],
  [/\b(?:heroes|hero)\b/i, 'Hero'],
  [/\b(?:crucible|aram|brawl|nitro|overclocked|labs)\b/i, 'Mode'],
  [
    /\b(?:jungle|orb prime|fangtooth|minions?|monsters?|towers?|objectives?|structures?|gameplay|systems?|general changes|economy|gold|buffs?)\b/i,
    'Systems',
  ],
  [
    /\b(?:store|skin|loot|ranked|account|reward|battle pass|matchmaking|event|season|weekend|cosmetic|bundle|sale)\b/i,
    'Other',
  ],
  [/\b(?:bug|issues|fixes)\b/i, 'Fixes'],
]
const systemNames = [
  'Blink',
  'Jump',
  'Jumping',
  'Movement',
  'Gravity',
  'Cleanses',
  'Projectile',
  'Minions',
  'Minion',
  'Fangtooth',
  'Orb Prime',
  'Mini Prime',
  'Inhibitor',
  'Towers',
  'Tower',
  'Gold',
  'Jungle',
  'River Buff',
  'Red Buff',
  'Blue Buff',
  'Orange Buff',
  'Green Buff',
  'Bounties',
  'Tenacity',
  'Armor',
  'Basic Attacks',
  'Critical Strike',
  'Structures',
  'Attack Speed',
  'XP',
]
export function dictionary({ heroes, items, eternals, augments, abilities }) {
  const names = new Map()
  const add = (name, group) => {
    const key = lower(name)
    if (key.length > 2) names.set(key, [group, name])
  }
  for (const name of systemNames) add(name, 'Systems')
  for (const { id, name } of heroes) {
    for (const ability of Object.values(abilities[id])) add(ability.name, 'Hero')
    for (const aug of augments[id]) add(aug.name, 'Augment')
    add(name, 'Hero')
  }
  for (const { name } of items) add(name, 'Equipment')
  for (const { name } of eternals) add(name, 'Eternal')
  return names
}

const amount = String.raw`[+−-]?(?:\d[\d,]*(?:\.\d+)?|\.\d+)(?:%|[sgux]\b|°)?`
const series = String.raw`${amount}(?:\s*[/–-]\s*${amount})*`
const pair = new RegExp(String.raw`\bfrom\s+(${series})\s+(?:to|→)\s+(${series})`, 'i')
const attribute = /^[\p{L}\d +'%().:/&-]{2,62}$/u
const measure =
  /damage|stack|hit|armor|cost|heal|range|distance|speed|power|shield|resist|reg(en|eneration)|radius|attack|haste|bonus|base|gold|time|mana|growth|speed|health|range|cooldown|ratio|scal|duration|penetration|delay|charge|jump|movement|cleave|tenacity|slow|root|buff|lifesteal|energy|height|stun|multiplier|reduction|chance|maximum|minimum|drain|interval|immunity|hunger|crit|strength|xp|bounty|velocity|gravity|size|\b(?:bat|cd|hp)\b/i
function statLabel(raw) {
  const cleaned = raw
    .replace(/^\[.+?\]\s*/, '')
    .replace(/^(?:general|stats?)\s*:\s*/i, '')
    .replace(
      /\s*(?:increased|reduced|lowered|raised|changed|decreased|adjusted|rebalanced|buffed|nerfed|reworked|improved|rescaled|shifted|updated|is now|now|went|:)\s*$/i,
      '',
    )
    .trim()
  if (!attribute.test(cleaned) || !measure.test(cleaned) || cleaned.split(' ').length > 8) return ''
  return cleaned
}

function subject(text, names) {
  const title = text
    .replace(/^[(][^)]*[)]\s*/, '')
    .split(/[:[]/)[0]
    .trim()
  const values = title.split(/\s+\/\s+/).map((t) => names.get(lower(t)))
  if (values.length > 1 && values.every((v) => v && v[0] === values[0][0]))
    return [values[0][0], values.map((v) => v[1]).join(' / ')]
  return names.get(lower(title))
}

export function extract(lines, names) {
  let group = 'Other',
    who = '',
    part = '',
    base = '',
    heading = ''
  const rows = [],
    gaps = []
  const start = lines.findIndex((l) => l.startsWith('# '))
  for (const [index, raw] of lines.entries()) {
    if (index < start) continue
    if (/^(?:Follow us on:|【\d+†← Previous|【\d+†Next →|Predecessor is a game made by:)/i.test(raw)) break
    for (const m of raw.matchAll(/\[Unsupported [^:]+: ([^\]]+)\]/g)) gaps.push([index, m[1]])
    // Image-only headings carry no reliable subject. Never propagate the previous one.
    if (/^【\d+†Image:.*】$/.test(raw) && !raw.replace(/【.*?】/g, '').trim()) {
      who = ''
      part = ''
      const named = subject(raw.split('Image: ')[1].split('†')[0], names)
      if (named) [group, who] = named
      continue
    }
    const clean = raw
      .replace(/【\d+†Image:.*?】/g, ' ')
      .replace(/【\d+†([^】†]+).*?】/g, '$1')
      .replace(/^\s*(?:#+|>|[*◆▪•])\s*/, '')
      .replaceAll('\u00a0', ' ')
      .replaceAll('’', "'")
      .trim()
    if (!clean || clean.startsWith('[Button:')) continue
    if (/^## /i.test(raw)) {
      group = categories.find(([pattern]) => pattern.test(clean))?.[1] ?? 'Other'
      who = ''
      part = ''
      base = group
    }
    const header = /^#{2,5} /.test(raw) || /^.{1,55}:\s*$/.test(clean)
    if (header) {
      heading = clean.replace(/:$/, '').replace(/^\(.*?\)\s*/, '')
      const named = subject(heading, names)
      if (named) {
        if (/\[/.test(heading)) {
          part = named[1]
          group = named[0]
        } else {
          ;[group, who] = named
          part = ''
        }
      } else if (/^general$/i.test(heading)) {
        part = ''
        group = base
      } else if (/^### /.test(raw)) {
        group = categories.find(([pat]) => pat.test(heading))?.[1] ?? base
        who = ''
        part = ''
      } else if (/\[/.test(heading)) {
        part = ''
        group = /augment/i.test(heading) ? 'Augment' : base
      } else {
        part = ''
        if (group !== 'Hero' || /^#### /.test(raw)) who = ''
      }
    }
    for (const piece of clean.split(/(?:\.\s*)?-\s+(?=[A-Z([])|◆|▪️?|•/)) {
      const field = piece.trim()
      if (!field) continue
      const named = subject(field, names)
      if (named && field.endsWith(':')) {
        if (field.includes('[')) {
          part = named[1]
          group = named[0]
        } else {
          ;[group, who] = named
          part = ''
        }
      }
      const tokens = numericTokens(field)
      if (!tokens.length) continue
      const found = field.match(pair)
      const label = statLabel(field.slice(0, found?.index ?? field.search(/\d/)))
      const context = part ? [who, part].filter(Boolean).join(' · ') : who
      const category = group || 'Other'
      rows.push([index, category, context, label, tokens.join(' '), found?.[1] ?? '', found?.[2] ?? ''])
    }
  }
  return { rows, gaps }
}
