import { selectBuild, selectAlternatives } from './build-selection.js'
import { interactions } from './build-combinations.js'
import { itemReason } from './item-reasons.js'
import { goalLabel } from './item-goals.js'
import { xyrisFactor } from './kills.js'
import { stackNote } from './stacking.js'

function augmentReason(c, entry) {
  // The damage converted by Mystic Marksman is distinct from its scaling.
  // Describe that trade and the other high-impact triggers at the point of use.
  const tactics = {
    'mystic-marksman':
      c.armor > c.magicResist
        ? 'Knock, Knock! deals magical damage to bypass physical armor.'
        : 'Knock, Knock! deals magical damage. It still scales with both power types.',
    'snipers-bounty': 'Keep physical damage on Knock, Knock! and earn gold on last hits.',
    'heavy-caliber': 'Trade rapid fire for six triple-damage shots and 100 more range.',
    'scorched-earth': 'Leave napalm where enemies close in. Mines and grenades burn the area for 3s.',
    'red-mist': c.antiheal
      ? 'Against anti-heal, gain attack speed per nearby Bloodlust target.'
      : 'Spread Bloodlust to stack 10% total attack speed per nearby target.',
    'lust-for-blood': 'Focus one enemy. At full Bloodlust stacks, damage against them restores health.',
    'jungle-invasion': 'Gain physical power in the jungle, doubled on the enemy side.',
    'feral-ambush': 'Reach targets with Ambush from 10% farther away.',
  }
  return tactics[entry.id] ?? entry.text
}

function eternalReason(c, e) {
  if (e.id === 'xyris') {
    const units = c.player.conditions.unitKills ?? 0
    const factor = xyrisFactor({ ...c.player, eternal: e.id })
    return `At ${units} unit kills, gain ${Number(((factor - 1) * 100).toFixed(1))}% damage.`
  }
  if (e.id === 'krix')
    return c.melee
      ? 'Periodically gain health on basic hits. Bonus true damage and healing scale with max health.'
      : 'Ranged basic hits give 40% of the usual damage and health gain.'
  if (e.id === 'thraex' && c.offlane)
    return 'Keep attacking your lane opponent to deal more damage to them and take less in return.'
  if (e.id === 'knell' && c.armored)
    return 'Strip both armor types with repeated hits and keep 70% of the armor removed.'
  if (e.id === 'vesh' && c.poke)
    return 'Follow each damaging ability with 3s of extra damage. The bonus grows with match time.'
  if (e.id === 'exarch' && c.carries)
    return 'Heal or shield an attacking ally to grant 10% total attack speed and extra on-hit damage for 4s.'
  return e.hint
}

function explain(db, c, key, pick) {
  const { entry, branch } = pick
  if (branch) {
    const path = [branch.start, branch.middle, entry.id].map((id) => db.items.get(id).name)
    return `${path.join(' → ')}. ${stackNote(entry.id) ?? entry.hint}`
  }
  if (key === 'augment') return augmentReason(c, entry)
  if (key === 'eternal') return eternalReason(c, entry)
  if (key === 'first' || key === 'second') return entry.text
  if (pick.goal) {
    const { label, context } = goalLabel(db, pick.goal)
    return `${label} · ${context}`
  }
  return itemReason(db, entry, pick)
}

// The tournament only needs selected players. Format their choices when the app asks for them.
function describe(db, { kit, reasons, ...plan }) {
  plan.reasons = Object.fromEntries(
    Object.entries(reasons).map(([key, pick]) => [key, explain(db, kit, key, pick)]),
  )
  if (plan.futureCrest) {
    const { id, score } = plan.futureCrest
    plan.futureCrest = { id, score, reason: explain(db, kit, 'crest', plan.futureCrest) }
  }
  if (plan.key) plan.reason = plan.key === 'futureCrest' ? plan.futureCrest.reason : plan.reasons[plan.key]
  if (plan.goal) plan.synergies = interactions(db, plan.player)
  return plan
}
export function planBuild(db, ...args) {
  return describe(db, selectBuild(db, ...args))
}
export function buildAlternatives(db, ...args) {
  return selectAlternatives(db, ...args).map((variant) => describe(db, variant))
}
