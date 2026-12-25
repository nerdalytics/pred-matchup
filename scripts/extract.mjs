import { fillHeaders } from './headings.mjs'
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
  for (const [group, list] of [
    ['Hero', heroes],
    ['Equipment', items],
    ['Eternal', eternals],
  ]) {
    for (const { name } of list) names.set(`banner-${lower(name)}`, [group, name])
  }
  // Older equipment and consumables can have banners even when unavailable in the shop.
  for (const name of [
    'Refillable Potion',
    'Divine Potion',
    'Protection Tonic',
    'Void Helmet',
    'Ceruleon Stone',
    'Stamina Tonic',
    'Stealth Ward',
    'Solstone',
    'Sentry',
    'Intellect Tonic',
    'Strength Tonic',
    'Quantum Core',
    'Rejuvination Robe',
    'Bonesaw',
    'Requiem',
    'Boneseeker',
    'Wellspring',
  ]) {
    const key = `banner-${lower(name)}`
    if (!names.has(key)) names.set(key, ['Equipment', name])
  }
  return names
}

const amount = String.raw`[+−-]?(?:\d[\d,]*(?:\.\d+)?|\.\d+)(?:%|[sgux]\b|°)?`
const series = String.raw`${amount}(?:\s*[/–-]\s*${amount})*`
const pair = new RegExp(String.raw`\bfrom\s+(${series})\s+(?:to|→)\s+(${series})`, 'i')
const attribute = /^[\p{L}\d +'%().:/&–-]{2,86}$/u
const measure =
  /damage|stack|hit|armor|cost|heal|range|distance|speed|power|shield|resist|reg(en|eneration)|radius|attack|haste|bonus|base|gold|time|mana|growth|speed|health|range|cooldown|ratio|scal|duration|penetration|delay|charge|jump|movement|cleave|tenacity|slow|root|buff|lifesteal|energy|height|stun|multiplier|reduction|chance|maximum|minimum|drain|interval|immunity|hunger|crit|strength|xp|bounty|velocity|gravity|size|air control|width|pitch|threshold|blocking window|cast frame|omnivamp|blight|level|\bcs\b|creep score|initial spawn|price|sell value|fire rate|\b(?:bat|cd|hp)\b/i
function statLabel(raw) {
  const cleaned = raw
    .replace(/^\[.+?\]\s*/, '')
    .replace(/^(?:general|stats?)\s*:\s*/i, '')
    .replace(
      /\s*(?:increased|reduced|lowered|raised|changed|decreased|adjusted|rebalanced|buffed|nerfed|reworked|improved|rescaled|shifted|updated|is now|now|went|:)\s*$/i,
      '',
    )
    .trim()
  const explicitChange = /\s(?:increased|decreased|changed|raised|reduced|lowered)\s*$/i.test(raw)
  if (
    !attribute.test(cleaned) ||
    (!measure.test(cleaned) && !explicitChange) ||
    cleaned.split(' ').length > 12
  )
    return ''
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

const endArticle = /^(?:Follow us on:|【\d+†← Previous|【\d+†Next →|Predecessor is a game made by:)/i
const imageRef = /【\d+†Image:[^】]*】/g
export function bannerName(file, names, section) {
  if (file === 'patch_sparrow_copy_4a200f3544.png') return ['Hero', 'Steel']
  if (/^O44u_6ldxeg_X8ps3f_M_Bohk_R6_Iu_X_Lf_WD_m_Zt_Wm_s8_Ro_Q_973350bf66(?:_5252ed3050)?\.png$/.test(file))
    return ['Hero', 'Boris']
  const match =
    /^(?:(?:Web_Banner|patch|t)_)?(?:(Items|Eternal)_)?(.+?)(?:_[a-f0-9]{10})+\.(?:png|webp|jpg)$/i.exec(file)
  if (!match) return
  const generic = !/^(?:Web_Banner|patch)_/i.test(file)
  const stem = lower(match[2].replace(/_(?:[123]|new)$/i, ''))
  const aliases = new Map([
    ['iggyandscorch', 'iggyscorch'],
    ['neon', 'n3on'],
    ['grim', 'grimexe'],
  ])
  const label = names.get(`banner-${aliases.get(stem) ?? stem}`)
  const expected = match[1] ? (match[1].toLowerCase() === 'items' ? 'Equipment' : 'Eternal') : 'Hero'
  if (generic && section !== label?.[0]) return
  if (label?.[0] === expected || (!match[1] && section === 'Equipment' && label?.[0] === 'Equipment'))
    return label
}

export function extract(lines, names, images = []) {
  let group = 'Other',
    who = '',
    part = '',
    base = '',
    heading = ''
  const rows = [],
    gaps = []
  const start = lines.findIndex((l) => l.startsWith('# '))
  const end = lines.findIndex((line, i) => i >= start && endArticle.test(line))
  const count = lines
    .slice(Math.max(start, 0), end < 0 ? undefined : end)
    .reduce((n, line) => n + (line.match(imageRef)?.length ?? 0), 0)
  // Previous and Next are text links in the public extract. The HTML
  // includes a trailing thumbnail for each. Reject any other misalignment.
  const navigation = lines[end]?.match(/【\d+†(?:← Previous|Next →)/g)?.length ?? 0
  const aligned = count + navigation === images.length
  let image = 0,
    banner = null
  for (const [index, raw] of lines.entries()) {
    if (index < start) continue
    if (index === end) break
    const refs = raw.match(imageRef)?.length ?? 0
    image += refs
    if (refs) banner = null
    for (const m of raw.matchAll(/\[Unsupported [^:]+: ([^\]]+)\]/g)) gaps.push([index, m[1]])
    // Reset at each image. Use only a recognized heading or explicit alt text.
    if (/^【\d+†Image:.*】$/.test(raw) && !raw.replace(/【.*?】/g, '').trim()) {
      who = ''
      part = ''
      if (
        aligned &&
        (refs === 1 || (refs === 2 && /^(?:light_line|heavy_line|bottom_separator)_/.test(images[image - 2])))
      )
        banner = bannerName(images[image - 1], names, group)
      const named = banner ?? subject(raw.split('Image: ')[1].split('†')[0], names)
      if (named) [group, who] = named
      continue
    }
    const clean = raw
      .replace(/【\d+†Image:.*?】/g, ' ')
      .replace(/【\d+†([^】†]+).*?】/g, '$1')
      .replace(/^\s*(?:#+|>|[*◆▪•●])\s*/, '')
      .replaceAll('\u00a0', ' ')
      .replaceAll('’', "'")
      .trim()
    if (!clean || clean.startsWith('[Button:')) continue
    if (/^### ARAM Heroes\b/i.test(raw)) base = 'ARAM'
    if (base === 'ARAM' && !raw.startsWith('#') && names.get(`banner-${lower(clean)}`)?.[0] === 'Hero') {
      group = 'Hero'
      who = names.get(`banner-${lower(clean)}`)[1]
      part = ''
      continue
    }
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
        group = banner?.[0] ?? base
      } else if (/^major blessing$/i.test(heading) && banner?.[0] === 'Eternal') {
        part = 'Major Blessing'
        group = 'Eternal'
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
      const row = [index, category, context, label, tokens.join(' '), found?.[1] ?? '', found?.[2] ?? '']
      if (banner && who === banner[1]) row.push(image)
      rows.push(row)
    }
  }
  // The Drongo banner in 0.12 interrupts the ReCrunch entry. Keep the
  // correct hero from the text and remove the misleading image reference.
  for (const row of rows) {
    const file = images[row[7] - 1]
    if (
      file === 'patch_drongo_7ff62e6035.png' &&
      /^Healing/.test(row[3]) &&
      lines.slice(Math.max(0, row[0] - 7), row[0]).some((line) => /^#### ReCrunch /.test(line))
    ) {
      row[2] = 'Crunch · ReCrunch'
      row.length = 7
    }
  }
  fillHeaders(lines, rows)
  return { rows, gaps, images }
}
