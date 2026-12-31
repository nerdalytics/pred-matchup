import { stances } from './loadout.js'

export const stanceOptions = {
  eden: { id: stances.eden, options: { 0: 'Ranged', 1: 'Melee', auto: 'Auto' } },
  wukong: { id: stances.wukong, options: { 0: 'Body', 1: 'Spirit', auto: 'Auto' } },
}

const labels = {
  lotusDamage: 'Lotus damage rolls',
  doom: 'Doom stacks',
  souls: 'Souls',
  nearby: 'Nearby heroes',
  'augment-zarus-master-of-spears-active': 'Preview thrown Spear of Nyr',
  fda: 'FDA stacks',
  essence: 'Essence collected',
  uniqueTakedowns: 'Different heroes taken down',
  consumeHealth: 'Permanent HP from Consume',
  coliseumPower: 'Permanent physical power from Coliseum',
  molotovHits: 'Previous Molotov explosion hits on heroes',
  jungle: 'In jungle',
  behemoth: 'Behemoth active',
  terraLearned: 'Ultimate learned',
  unyielding: 'Ultimate active',
  tower: 'Under a tower',
  drone: 'Solstone Drone',
  rust: 'Rust stacks on target',
  breach: 'Breach on target',
  corrode: 'Corrode stacks on target',
  magnify: 'Shredding Spells stacks on target',
  golem: 'Stone Skin stacks',
  mistwood: 'Mistwood Guard at 100 charges',
  ionizing: 'Shielded with Transference',
  undying: 'Unbroken Will active',
  pride: 'Vainglory stacks',
  intimidation: 'Target in Citadel range',
  forticus: 'Forticus stacks',
  citadel: 'Enemies in Citadel range',
  cuirass: 'Cuirass stacks',
  alternatorHits: 'Alternator · Alternate casts that damaged heroes',
  driveExecutions: 'Catalytic Drive · Executions',
  demise: 'Starting Demise stacks · Malady',
  farseer: 'Starting Farseer stacks · Soulbinder',
  malice: 'Starting Malice charges',
  pendulum: 'Starting Pendulum charges',
  zeroG: 'Starting ZeroG charges',
  tremor: 'Starting Tremor charges',
  momentum: 'Starting Momentum charges',
  saphir: 'Saphir’s Mantle active',
  saphirHealth: 'Permanent HP from mantle',
  razorback: 'Razorback active',
  ortusTakedowns: 'Starting Ortus stacks · Takedowns during Limit Breaker',
  obeliskSouls: 'Starting Obelisk souls',
  extraHealth: 'Other bonus HP',
}

export function conditionLabel(db, { id, toggle, source }) {
  if (!source) return labels[id]
  if (toggle) return `${source.name} ${id.endsWith('-ready') ? 'ready' : 'active'}`
  return db.blessings?.stacks?.[id] ?? source.stackLabel ?? `${source.name} stacks`
}
