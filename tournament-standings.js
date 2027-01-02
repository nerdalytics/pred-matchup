import { fightSettings } from './match-rules.js'
import { sharedRounds } from './tournament-depths.js'
import { evolvedRounds } from './tournament-generations.js'
import { loadouts } from './tournament-loadouts.js'
import { createRun } from './tournament-run.js'
import { inventories } from './tournament-space.js'
import { canUpgradePurchases, upgradePurchases } from './tournament-update.js'

// A standings file can continue the search but cannot answer individual
// matchup queries. Keep it separate from every version of the score log.
export const standingsFormat = 'pred-matchup-standings-v1'

export function standingsFile(manifest, engine, state) {
  if (manifest.mode !== 'all') throw new Error('Choose Cumulative duels to export standings.')
  engine.validate(state)
  const { done, depth, parents, rows, improvements } = state
  const groups = engine
    .frozen()
    .map((group) =>
      group.map(({ player: p, name }) => [
        p.hero,
        p.role,
        p.items,
        p.crest,
        p.eternal,
        p.minors,
        p.augment,
        name,
      ]),
    )
  return {
    format: standingsFormat,
    balance: manifest.balance,
    seconds: manifest.fight.seconds,
    evolved: evolvedRounds(manifest),
    groups,
    state: { done: Number(done), depth: Number(depth), parents, rows, improvements },
  }
}

function invalid() {
  throw new Error('Invalid tournament standings. Choose an exported Cumulative duels standings file.')
}

// Recreate each player from catalogue IDs only. Never accept player state,
// combat settings, computed rankings or a storage revision from a file.
function entrants(db, hero, group) {
  const gear = inventories(db, hero)
  const drafts = loadouts(db, hero)
  return group.map((parts) => {
    if (!Array.isArray(parts) || parts.length !== 8) invalid()
    const [id, role, items, crest, eternal, minors, augment, name] = parts
    if (
      id !== hero ||
      !Array.isArray(items) ||
      items.length !== 6 ||
      !Array.isArray(minors) ||
      minors.length !== 2 ||
      typeof name !== 'string' ||
      name.length > 240
    )
      invalid()
    const player = drafts.at(drafts.indexOf({ hero, role, crest, eternal, minors, augment }))
    const ordered = gear.at(gear.indexOf(items))
    if (!player || !ordered || ordered.some((item, i) => item !== items[i])) invalid()
    player.items = ordered
    return { player, name }
  })
}

export function readStandings(db, file, balance) {
  if (file?.format !== standingsFormat || !file.state || !balance) invalid()
  // Avoid rebuilding every entrant for a save from different combat rules.
  if (file.balance !== balance && !canUpgradePurchases(file.balance, balance))
    throw new Error('These standings use a different tournament version.')
  const { seconds, evolved, groups } = file
  const { done, depth, parents, rows, improvements } = file.state
  const heroes = [...db.heroes.keys()]
  if (
    !Number.isInteger(seconds) ||
    seconds < 5 ||
    seconds > 60 ||
    !Number.isSafeInteger(evolved) ||
    evolved < sharedRounds ||
    evolved % 10 !== 0 ||
    !Number.isSafeInteger(done) ||
    done < 1 ||
    !Number.isSafeInteger(depth) ||
    depth < 0 ||
    !Array.isArray(rows) ||
    rows.length < depth * heroes.length ||
    !Array.isArray(groups) ||
    groups.length !== heroes.length ||
    !groups.every(
      (g) =>
        Array.isArray(g) &&
        g.length === groups[0].length &&
        ((evolved === sharedRounds && [20, 30, sharedRounds].includes(g.length)) ||
          (g.length === evolved && depth >= evolved - 10) ||
          (g.length >= evolved && g.length <= depth + 1)),
    )
  )
    invalid()
  const state = { done: BigInt(done), depth: BigInt(depth), parents, rows, improvements }
  const config = {
    mode: 'all',
    balance: file.balance,
    fight: fightSettings({ seconds, minute: 30, peak: true }),
    groups: groups.map((group, i) => entrants(db, heroes[i], group)),
    evolved,
  }
  const manifest = upgradePurchases(db, config, state, balance)
  const engine = createRun(db, manifest)
  engine.validate(state)
  const { total, builds, fightsPerPair } = engine
  return {
    ready: { ...manifest, total, builds, fightsPerPair, standingsOnly: true },
    state,
    engine,
  }
}
