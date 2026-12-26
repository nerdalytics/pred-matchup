import { stats } from './stats.js'
import { choiceButton } from './choices.js'

const effects = {
  antiheal: 'Anti-heal',
  antiShield: 'Anti-shield',
  antiCrit: 'Anti-crit',
  antiHealth: 'Anti-health',
  antiAttack: 'Anti-attack',
  physicalPen: 'Physical penetration',
  magicPen: 'Magic penetration',
  shred: 'Armor shred',
  cleanse: 'Cleanse',
  cc: 'Crowd control',
  heal: 'Healing',
  allyHeal: 'Ally healing',
  onHit: 'On hit',
  shield: 'Shield',
  mobile: 'Mobility',
  defense: 'Defense',
  burst: 'Burst',
  attacks: 'Basic attacks',
  poke: 'Poke',
  peel: 'Peel',
  engage: 'Engage',
  dive: 'Dive',
  scaling: 'Scaling',
}
const classes = ['Assassin', 'Enchanter', 'Fighter', 'Mage', 'Marksman', 'Tank']
const alphabetic = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })
export const tiers = ['All', 'Tier 1', 'Tier 2', 'Tier 3', 'Evolved']
export const defaultTier = 'Tier 3'
const order = { az: 'Name A–Z', za: 'Name Z–A', low: 'Lowest cost', high: 'Highest cost' }
const byName = (a, b) => alphabetic(a[1], b[1])

// Some stat grants, including Ultimate Haste, come from permanent passives.
// Index them for discovery without adding the bonus a second time to builds.
export function itemBonuses(db, id) {
  const keys = Object.keys(db.itemStats[id] ?? {})
  for (const effect of db.modifiers?.[id] ?? []) {
    if (effect.scope === 'stats' && effect.flat > 0 && effect.stat) keys.push(effect.stat)
  }
  return keys
}

export function hasteSearch(query) {
  return ['abilityHaste', 'ultimateHaste'].find((key) => key.toLowerCase() === query)
}

function filterOptions(db, type) {
  const suggested = type === 'suggested'
  const crest = type === 'crest'
  const entries = [...db.items.values()].filter((item) => (item.tier === 'crest') === crest)
  const keys = new Set(entries.flatMap((item) => itemBonuses(db, item.id)))
  const bonuses = Object.entries(stats)
    .filter(([stat]) => keys.has(stat))
    .sort(byName)
  const tags = Object.entries(effects)
    .filter(([tag]) => entries.some((i) => i.tags.includes(tag)))
    .sort(byName)
  const sorts = crest
    ? { az: 'Path A–Z', za: 'Path Z–A' }
    : suggested
      ? { best: 'Best match', ...order }
      : { fit: 'Hero fit', ...order }
  const bonus = {
    '': 'Stat or effect',
    ...Object.fromEntries(bonuses),
    ...Object.fromEntries(tags.map(([k, v]) => [`tag-${k}`, v])),
  }
  const group = suggested
    ? { kind: { all: 'All picks', Counter: 'Counters', Synergy: 'Synergies', Core: 'Core' } }
    : { build: { '': 'All classes', ...Object.fromEntries(classes.map((c) => [c.toLowerCase(), c])) } }
  return { order: sorts, bonus, ...group }
}

export function shopFilters(db, type, state = {}) {
  const noun = type === 'suggested' ? 'suggestions' : type === 'crest' ? 'crests' : 'items'
  const { order, bonus, kind, build } = filterOptions(db, type)
  const fields = Object.keys(bonus)
  const groups = {}
  const stat = fields.find((k) => k && !k.startsWith('tag-'))
  const tag = fields.find((k) => k.startsWith('tag-'))
  if (stat) groups[stat] = 'Stat'
  if (tag) groups[tag] = 'Effect'
  const field = (key, label, values, headings) =>
    choiceButton(label, `data-shop="${key}"`, values, state[key], headings)
  return `<div class="shop-filters" data-shop-for="${type}">
    ${field('order', `Sort ${noun}`, order)}
    ${field('bonus', `Filter ${noun} by stat or effect`, bonus, groups)}
    ${kind ? field('kind', 'Filter suggestions', kind) : field('build', `Class for ${noun}`, build)}
    <button class="link" data-clear-shop="${type}">Clear filters</button>
  </div>`
}

function shopKey(match, type, seat) {
  const hero = seat === 'trial' ? match.trial.hero : match.players[seat].hero
  return `${match.mode}:${hero || `seat-${seat}`}:${type}`
}

export function shopFor(match, type, seat = 0) {
  return match.shops[shopKey(match, type, seat)] ?? {}
}

export function rememberShop(match, type, seat, state) {
  const key = shopKey(match, type, seat)
  if (state) match.shops[key] = state
  else delete match.shops[key]
}

export function restoreShops(db, shops, modes) {
  const restored = {}
  if (!shops || typeof shops !== 'object') return restored
  const allowed = new Map()
  for (const [key, raw] of Object.entries(shops)) {
    const [mode, hero, type, ...extra] = key.split(':')
    if (
      extra.length ||
      !modes.includes(mode) ||
      (!db.heroes.has(hero) && !/^seat-\d$/.test(hero)) ||
      !['item', 'crest', 'suggested'].includes(type) ||
      !raw ||
      typeof raw !== 'object'
    )
      continue
    if (!allowed.has(type)) allowed.set(type, filterOptions(db, type))
    const clean = {}
    for (const [name, opts] of Object.entries(allowed.get(type))) {
      if (typeof raw[name] === 'string' && Object.hasOwn(opts, raw[name])) clean[name] = raw[name]
    }
    if (type === 'item' && tiers.includes(raw.tier)) clean.tier = raw.tier
    if (type !== 'suggested' && typeof raw.query === 'string') clean.query = raw.query.slice(0, 120)
    restored[key] = clean
  }
  return restored
}

export function accepts(db, entry, { bonus, build } = {}) {
  if (build && !entry.builds.includes(build)) return false
  if (!bonus) return true
  return bonus.startsWith('tag-')
    ? entry.tags.includes(bonus.slice(4))
    : itemBonuses(db, entry.id).includes(bonus)
}

export function compareItems(a, b, sort) {
  const name = alphabetic(a.name, b.name)
  if (sort === 'za') return -name
  if ((sort === 'low' || sort === 'high') && (a.cost == null || b.cost == null)) {
    return Number(a.cost == null) - Number(b.cost == null) || name
  }
  if (sort === 'low') return a.cost - b.cost || name
  if (sort === 'high') return b.cost - a.cost || name
  return name
}

export function sortedPicks(db, picks, state = {}) {
  const filtered = picks.filter(
    ({ entry, kind }) =>
      accepts(db, entry, state) && (!state.kind || state.kind === 'all' || kind === state.kind),
  )
  if (state.order && state.order !== 'best')
    filtered.sort((a, b) => compareItems(a.entry, b.entry, state.order))
  return filtered
}

export function readShop(parent) {
  return Object.fromEntries([...parent.querySelectorAll('[data-shop]')].map((e) => [e.dataset.shop, e.value]))
}
