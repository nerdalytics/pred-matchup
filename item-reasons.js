import { format, stats } from './stats-view.js'

export function alternateReason(db, hero, id, { multiplier }) {
  const name = db.abilities?.[hero]?.alternative?.name || 'the alternate ability'
  const percent = Math.round((multiplier - 1) * 100)
  return `${db.items.get(id).name} adds ${percent}% damage to ${name}${name.endsWith('!') ? '' : '.'}`
}

export function fitLabel({ key, amount }) {
  return `${stats[key]} ${format(key, amount, true)}`
}

const reactions = {
  'heal:antiheal': 'Reduce healing',
  'shield:antiShield': 'Break through shields',
  'crit:antiCrit': 'Soften critical hits',
  'attacks:antiAttack': 'Counter basic attacks',
  'armor:physicalPen': 'Pierce physical armor',
  'magicResist:magicPen': 'Pierce magical armor',
  'health:antiHealth': 'Punish high health',
  'tank:antiHealth': 'Wear down the front line',
  'tank:physicalPen': 'Prepare for physical armor',
  'tank:magicPen': 'Prepare for magical armor',
  'cc:cleanse': 'Escape crowd control',
  'cc:tenacity': 'Shorten crowd control',
  'dive:peel': 'Protect against dives',
  'burst:shield': 'Survive burst damage',
  'poke:heal': 'Recover between fights',
  'physical:armor': 'Block physical damage',
  'magical:magicResist': 'Block magic damage',
  'scaling:burst': 'Look for early kills',
}

const synergies = {
  'attacks:onHit': 'Add damage to repeated hits',
  'onHit:attacks': 'Trigger on-hit effects more often',
  'crit:attacks': 'Make more use of critical chance',
  'attacks:crit': 'Add critical damage to fast attacks',
  'poke:haste': 'Poke more often',
  'scaling:scaling': 'Build for extended matches',
  'burst:burst': 'Amplify burst damage',
  'heal:defense': 'Stay alive to keep healing',
  'shield:defense': 'Layer defenses',
  'shred:attacks': 'Keep armor reduction active',
  'peel:haste': 'Use protective abilities more often',
  'health:armor': 'Back up health with physical armor',
  'health:magicResist': 'Back up health with magical armor',
}

const allies = {
  shred: 'Soften targets for',
  attacks: 'Speed up attacks for',
  peel: 'Protect',
  burst: 'Follow up on control from',
}

export function sourceName(db, source) {
  if (!source) return
  return source.hero ? `${db.heroes.get(source.hero).name} · ${source.name}` : source.name
}

export function itemReason(db, entry, { key, reason }) {
  if (!reason) return entry.hint
  const { alternate, hero, threat, signal, source } = reason
  if (alternate) return alternateReason(db, hero, entry.id, alternate)
  const name = sourceName(db, source)
  if (threat) return `${reactions[`${threat}:${key}`]} vs ${name}.`
  if (signal) return `${synergies[`${signal}:${key}`]} with ${name}.`
  return `${allies[key]} ${name}${key === 'peel' ? ' while they attack' : ''}.`
}
