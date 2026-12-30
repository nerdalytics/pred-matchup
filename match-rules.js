import { normalizeGroup } from './lineup-rules.js'
import { objectiveSettings } from './objectives.js'

export const roles = ['Offlane', 'Jungle', 'Midlane', 'Carry', 'Support']

export function catalog(
  heroes,
  items,
  eternals,
  strategy,
  heroStats = {},
  itemStats = {},
  abilities = {},
  scaling = {},
  modifiers = {},
  timings = {},
  blessings = {},
  augments = {},
  bat = {},
  movement = {},
  mobility = {},
  recipes = {},
  crestPaths = [],
  combat = {},
) {
  const index = (rows) => new Map(rows.map((row) => [row.id, row]))
  return {
    heroes: index(heroes),
    items: index(items),
    eternals: index(eternals),
    strategy,
    heroStats,
    itemStats,
    abilities,
    scaling,
    modifiers,
    timings,
    blessings,
    augments,
    bat,
    movement,
    mobility,
    recipes,
    crestPaths,
    combat,
  }
}

export function player(hero = '') {
  return {
    hero,
    role: '',
    level: 1,
    ranks: {},
    hp: 100,
    targetHp: 100,
    targetMax: 2000,
    opponent: 'max',
    peak: false,
    eternal: '',
    minors: ['', ''],
    augment: '',
    conditions: {},
    crest: '',
    potion: 'refillable',
    items: Array(6).fill(''),
  }
}

// Normalize the same combat settings for live fights and tournament presets.
export function fightSettings(input) {
  const valid = (value, min, max, defaultValue) =>
    Number.isInteger(value) && value >= min && value <= max ? value : defaultValue
  const group = normalizeGroup(input?.group)
  const objectives = objectiveSettings(input?.objectives)
  return {
    ...(group && { group }),
    ...(objectives && { objectives }),
    seconds: valid(input?.seconds, 5, 60, 20),
    ally: valid(input?.ally, 0, 4, -1),
    enemy: valid(input?.enemy, 5, 9, -1),
    minute: valid(input?.minute, 0, 60, 0),
    terrain: ['jungle', 'cliffs', 'pads', 'ally-tower', 'enemy-tower'].includes(input?.terrain)
      ? input.terrain
      : 'open',
    peak: input?.peak === true,
    // This field and its position are part of existing tournament checkpoint keys.
    expanded: false,
    sides: [0, 1].map((i) => {
      const side = input?.sides?.[i]
      return {
        aim: valid(side?.aim, 40, 100, 80),
        jumps: side?.jumps === true,
        kite: side?.kite !== false,
        blink: ['engage', 'escape', 'off'].includes(side?.blink) ? side.blink : 'auto',
      }
    }),
  }
}

export function simulationMatch(role) {
  return {
    role,
    fight: fightSettings(),
    players: Array.from({ length: 10 }, () => player()),
    bans: ['', '', '', ''],
  }
}

export function conflicts(db, owner, item, slot = -1) {
  if (owner.hero === 'phase' && item.id === 'warp-stream') return true
  return owner.items.some((id, i) => {
    if (!id || slot === i) return false
    const owned = db.items.get(id)
    return (
      (id === item.id && item.tier !== 'component') ||
      (item.group && owned?.group === item.group) ||
      item.evolvesFrom === id ||
      owned?.evolvesFrom === item.id
    )
  })
}
