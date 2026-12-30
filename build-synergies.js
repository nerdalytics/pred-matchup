import { alternateReason } from './item-reasons.js'
import { stats } from './stats-view.js'
import { synergyPairs as rankPairs } from './synergy-rules.js'

function describe(db, hero, [left, right], detail = {}) {
  const name = db.items.get(right).name
  if (detail.field) {
    const label =
      detail.field === 'physicalPenetration' ? 'physical penetration' : stats[detail.field].toLowerCase()
    return `${db.items.get(left).name} converts ${name}’s ${label} into extra ${stats[detail.stat].toLowerCase()}.`
  }
  const spell = db.abilities?.[hero]?.[detail.slot]?.name
  const aid = right === 'lifecore' ? 'heals' : 'shields'
  switch (left) {
    case 'alternator': {
      const first = alternateReason(db, hero, left, detail.alternate)
      return right === 'soulbinder'
        ? `${first} Soulbinder adds magical power and increases ability damage at 1,450 range or more.`
        : `${first} The Perforator lets the hit ignore 30% of physical armor.`
    }
    case 'imperator':
      if (right === 'ashbringer')
        return 'Both items raise crit chance. A critical hit deals more damage with Imperator and refunds 12% of the remaining basic cooldowns with Ashbringer instead of 8%.'
      return detail.extra
        ? `Imperator boosts the damage of ${name}’s critical hits.`
        : `${name} raises crit chance. Imperator makes critical attacks hit harder.`
    case 'ashbringer':
      return `Ashbringer shortens non-ultimate cooldowns on basic hits. Casting ${spell} can prime ${name} for the next eligible hit.`
    case 'volcanica':
      return `Casting ${spell} primes ${name} when ready. Volcanica also shortens the other basic cooldowns.`
    case 'timewarp':
      return `Timewarp periodically shortens non-ultimate cooldowns. Casting ${spell} can prime ${name} for the next eligible hit.`
    case 'plasma-blade':
      return 'Plasma Blade powers both parts of Assault’s bonus. Imperator amplifies critical hits on the basic attack and the bonus.'
    case 'scattershot':
      return `Scattershot copies half of ${name}’s on-hit damage to up to two nearby enemies.`
    case 'storm-breaker':
      return `Storm Breaker’s charged lightning can carry ${name}’s on-hit damage to nearby enemies.`
    case 'magnify':
      return `Magnify lowers magic armor on ability hits, so ${name}’s burn can deal more damage.`
    case 'world-breaker':
      return `${name}’s burn can stack World Breaker’s magic damage bonus.`
    case 'flux-matrix':
      return 'Flux Matrix amplifies Fire Blossom’s magic damage against nearby enemies.'
    case 'tainted-bastion':
      return 'Tainted Guard blights basic attackers. Tainted Bastion blocks more of their damage.'
    case 'transference':
      return `${name} can trigger Transference’s armor bonus while its shield holds.`
    case 'lunaria':
      return `When ${name} ${aid} an ally, Lunaria can spend stored damage as extra healing.`
    case 'crystal-tear':
      return `When ${name} ${aid} an ally, Crystal Tear grants you both magical power and haste.`
    case 'devotion':
      return `Devotion boosts ${name}’s ${aid} on allies below 40% health.`
    case 'void-helm':
      return `Void Helm increases the healing you receive from ${name} by 20%.`
    case 'terminus':
      return `${name} adds lifesteal. Terminus turns excess lifesteal into a shield.`
    case 'fire-blossom':
      return `${name}’s health increases Fire Blossom’s burn damage at close range.`
    case 'salvation':
      return `${name}’s health makes Salvation’s low-health shield larger.`
    case 'fist-of-razuul':
      return `${name} raises max health, increasing Fist of Razuul’s charged hit and healing.`
    case 'oblivion-crown':
      return `Oblivion Crown multiplies the magical power from ${name} by 1.25.`
    case 'prophecy':
      return `${name}’s magical power adds damage to each Prophecy hit.`
  }
}

export function synergyPairs(db, player) {
  return rankPairs(db, player).map(({ items, score, detail }) => ({
    items,
    score,
    reason: describe(db, player.hero, items, detail),
  }))
}
