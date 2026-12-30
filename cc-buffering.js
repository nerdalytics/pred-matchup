// Patch 1.19, Systems → Ability CC Buffering Changes and individual
// hero notes. Key by the 1.19.1 ability name when labels disagree, e.g.
// Psychic Flare is Phase's primary in the pinned kit. See data/cc.md.
const buffered = {
  adele: ['alternative'],
  akeron: ['primary', 'secondary', 'alternative'],
  argus: ['primary'],
  aurora: ['primary', 'alternative'],
  boris: ['primary'],
  countess: ['secondary'],
  crunch: ['primary', 'secondary', 'alternative'],
  dekker: ['secondary'],
  drongo: ['primary', 'alternative'],
  gideon: ['primary', 'secondary', 'alternative'],
  greystone: ['secondary'],
  grux: ['secondary', 'alternative', 'ultimate'],
  'iggy-scorch': ['primary', 'secondary', 'alternative'],
  ikra: ['primary', 'secondary', 'alternative'],
  kaelen: ['secondary', 'alternative'],
  kallari: ['alternative'],
  kira: ['primary', 'alternative'],
  legion: ['ultimate'],
  'lt-belica': ['ultimate'],
  maco: ['alternative'],
  murdock: ['primary'],
  muriel: ['primary', 'secondary', 'alternative'],
  narbash: ['primary', 'secondary', 'alternative'],
  neon: ['primary', 'secondary', 'ultimate'],
  phase: ['primary'],
  renna: ['primary'],
  revenant: ['primary', 'secondary', 'ultimate'],
  riktor: ['alternative'],
  serath: ['alternative'],
  sevarog: ['primary', 'secondary', 'ultimate'],
  shinbi: ['primary'],
  skylar: ['ultimate'],
  steel: ['alternative'],
  'the-fey': ['primary'],
  twinblast: ['primary'],
  valmont: ['primary', 'secondary', 'alternative'],
  wraith: ['primary'],
  yurei: ['primary', 'alternative'],
  zarus: ['alternative'],
  zinx: ['primary', 'secondary'],
}

export function ccBuffered(a, slot) {
  if (a.p.hero === 'eden') return slot === (a.melee ? 'alternative' : 'primary')
  return buffered[a.p.hero]?.includes(slot) ?? false
}
