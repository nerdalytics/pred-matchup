// Scope summaries, not kit-completeness scores. Keep IDs aligned with
// data/heroes.json. Timing, movement and targeting assumptions are documented
// in data/hero-interactions.md.
const partial = (note) => ({ status: 'partial', note })
const uncertain = (note) => ({ ...partial(note), sourceGap: true })

export const heroCoverage = {
  adele: uncertain(
    'Imperial Lash roots enemies and moves Adele to the farthest hit. Queen’s Garden interrupts channels. Court of Roses requires a learned secondary and an ally. The fight uses 250 units for Acacia’s reach.',
  ),
  akeron: partial(
    'Hunger increases healing. Awakening reduces damage and improves Hellfire, Web Shot and Crushing Maw. The fight assumes Hunger resets after 10s of Awakening. Consume’s execute scaling is estimated. Web fields and terrain dives are omitted.',
  ),
  argus: partial(
    'Particle Shredder can continue at rank 5. Each hit to HP refreshes Disintegration for 2s. Shot timing and aim are estimates.',
  ),
  aurora: partial(
    'Hoarfrost and Cryoseism check nearby enemies. The replica can draw tower fire. Ice bridges have no terrain collision.',
  ),
  bayle: partial(
    'Cursed Edge bleeds after three hits. Kingslayer dashes with CC immunity to the first enemy hit and slams nearby enemies.',
  ),
  boris: partial(
    'Chrono Swipe applies on-hit effects twice. Ursine Burst dashes with CC immunity and grabs the first hero in its path. Dash timing is estimated.',
  ),
  countess: partial(
    'Eventide travels an estimated 1,200 units. Haemorrhage stacks have separate timers. Feast heals on bleeding targets. Its magical power unit is unverified.',
  ),
  crunch: partial('Re-Crunch repeats a cast with Turbo tracking. Punches use one selected target.'),
  dekker: uncertain(
    'Stasis Bomb uses 120 base damage at rank 3 from the 1.19.1 export. Patch 1.12 lists 110. Stun duration depends on range. Rocket Boots and vertical travel are omitted.',
  ),
  drongo: partial(
    'Old Rusty can detonate Rad Rounds. Its return path uses the same target. Shrapnel Cannon pushes enemies away and propels Drongo backward.',
  ),
  eden: partial(
    'Limit Break needs 300 Heat from level 1. Auto can switch stances. Ranged basic Heat, decay and switching decisions are estimates.',
  ),
  faith: partial('Kindred Light channels into one ally. Book Buddy chases misses without wall bounces.'),
  'feng-mao': partial(
    'Auto favors Safeguard, Hamstring and a dash through the enemy. The exit timing and path width are estimates. Earth Shatter executions earn a free recast.',
  ),
  gadget: partial(
    'Seek and Destroy slows. Security Gate roots but allows attacks. Droid speed, placement and area sizes are estimates.',
  ),
  gideon: partial(
    'Black Hole pulls over time. Torn Space moves the caster without simulating allied portal routes.',
  ),
  greystone: partial(
    'Make Way stacks armor shred. Stone Forged Soul clears anti-heal and restores health after 2.5s. The heal omits magical power scaling.',
  ),
  'grim-exe': partial(
    'Pulsefire makes both modes magical. Assault adds range, cleave and bonus damage that can crit. Below 30 mana, Sentry restores mana and builds attack speed. A charged Lightning Hawk hit can slow. GTFO interception is omitted.',
  ),
  grux: partial(
    'Smash charges and pulls along a line. Stampede can drag and slow heroes through incoming CC. Path width and timing are estimates, and walls are omitted.',
  ),
  howitzer: partial(
    'Grenades and missile volleys check nearby targets. Flight and bomb placement are approximate.',
  ),
  'iggy-scorch': partial(
    'Fire ignites Slick and oil pools. Turret cadence is estimated and turrets cannot be attacked.',
  ),
  ikra: partial(
    'Sovereigns shorten Hydroclasm. Harbinger hits refund Brine. Bubble geometry is approximate.',
  ),
  kaelen: partial('Razorstorm uses spin damage and Frostfall uses landing damage. Flight height is omitted.'),
  kallari: partial(
    'Dagger, dash and slash use target damage formulas. Extra jumps and map vision are omitted.',
  ),
  khaimera: partial(
    'Cull grants CC immunity during its six strikes. Rage, Unleash and Invigorate interact during combat. Leap paths ignore terrain.',
  ),
  kira: uncertain(
    'Mercy applies Vengeance and on-hit effects on HP loss. The model assumes 65% of bonus crit damage and one roll shared with Solarblade. Purge uses an estimated 800-unit radius and Kira stays still during the channel.',
  ),
  kwang: uncertain(
    'The model assumes Energized refunds time only if a bolt reaches hero HP. Blade placement and teleport paths are simplified.',
  ),
  legion: partial(
    'Shots scale with penetration and Heavy Caliber. Reload timing is omitted. Mine scatter and grenade paths are approximate.',
  ),
  'lt-belica': partial(
    'Pulsefire Rounds assumes all three bullets land together. Void Drone can zap enemy casts. Void Bomb detonates after 1s. Wave length and drone radius are estimates. Enemies do not attack drones.',
  ),
  maco: partial(
    'Maco Gift can heal an ally or damage an enemy. Mach Speed and roll displacement are omitted.',
  ),
  morigesh: partial(
    'Pestilence and Mark affect subsequent attacks and Curse. Swarm paths ignore map obstacles.',
  ),
  mourn: partial(
    'Abduct charges by distance and pulls the first enemy hit. Eclipse can be interrupted during its 1.08s channel. Fog of war is omitted.',
  ),
  murdock: partial(
    'Long Arm of the Law can be interrupted before it fires at 0.667s. Trap radii are estimated. Buckshot knockback and collateral sniper hits are omitted.',
  ),
  muriel: partial(
    'Reversal shields an ally immediately. The simulation allows interruption during the 0.6s charge, then treats Muriel as out of reach until she lands. Flight speed is estimated.',
  ),
  neon: partial(
    'Orb, dash follow-up and bomb damage use ability formulas. Orb trajectories are approximate.',
  ),
  narbash: partial(
    'Songs and drums affect nearby heroes. Thunk travels before impact. Pickup range is estimated.',
  ),
  phase: partial(
    'Phase can pull a linked ally to safety or into a fight. Lance slows build toward a root. Pull paths ignore terrain.',
  ),
  rampage: partial(
    'Pounce launches nearby heroes and can shatter a carried boulder. Rumble checks both hits. Jump range and launch distance are estimates.',
  ),
  renna: partial('Stupor can mesmerize and Soulfire uses wave damage. Hover height is omitted.'),
  revenant: partial(
    'Landing the fourth round clears the attack movement penalty and grants speed. Scar directs missiles and can root its target. Realm isolation is omitted.',
  ),
  riktor: partial(
    'Riplash can hook a jumping hero or be intercepted. Interrupting Skewer releases its victims. Hooks ignore minions and terrain.',
  ),
  scarlett: partial(
    'Swan Song restrains its first target and protects Scarlett from CC during her dive. Coup de Grâce heals near the marked hero on death. Zone radius is estimated.',
  ),
  serath: partial(
    'Ascend dives onto a chosen spot. Chastise resets basic attacks. Fallen Grace activates learned Heresy. Hover timing and pickup reach are estimates.',
  ),
  sevarog: partial(
    'Phantom Rush fears enemies along its path. Ability kills grant Souls and unlock tiers during combat. Dash length and armor aura radius are estimates.',
  ),
  shinbi: uncertain(
    'Circle Rhythm shields twice. All-Kill tracks marked heroes. Line Tempo travels 1,650 units in a straight line. The fight estimates Kiba’s melee reach at 300 units.',
  ),
  skylar: partial(
    'Atomiser finishes through CC and explodes on the first enemy in its path. Air combat uses horizontal distance.',
  ),
  sparrow: partial('Repeated shots build Relentless damage. Volley geometry is approximate.'),
  steel: partial(
    'Bull Rush pushes along a line. Force Shield slows on crossing and blocks selected projectiles. Positioning and wall width are estimates.',
  ),
  terra: partial(
    'Unstoppable Force cleanses and changes defenses. Suppression needs enemy tower terrain. The model estimates tower placement.',
  ),
  'the-fey': uncertain(
    'Harvest Nettles refunds 40% of its mana cost. Natural Infusion assumes a shared 6s expiry. Plant reach and placement are estimates.',
  ),
  twinblast: partial(
    'Each ordinary bullet applies on-hit effects at 55%. Both bullets share the hit and crit rolls. Rocket Dash repositions. Ventilate spread and basic attack growth are estimates.',
  ),
  valmont: partial('Exsanguinate uses swarm damage and healing. Lilith has no line-of-sight checks.'),
  wraith: partial(
    'Wraith can weave basic attacks between snipes. The model assumes one detonation per mark. Peekaboo! explodes within 325 units. Knock, Knock! has a 45-unit projectile radius. Sonar vision and terrain are omitted.',
  ),
  wukong: partial(
    'Auto switches stances. Clones trail Wukong in a line and mirror basics within reach. The delay per follower is estimated. Height and clone health are omitted.',
  ),
  yin: partial('Rising Storm tracks repeated hits. Reflection is limited to ranged basics.'),
  yurei: partial(
    'Soul Rip, exposed souls and Severance resets interact. Dash paths use estimated positions.',
  ),
  zarus: partial('Barricade guards against damage. Coliseum boundaries use simplified geometry.'),
  zinx: partial(
    'Triage clears the current attack movement penalty. Refibrillator burns stack independently. The upper limit is unknown. Bad Medicine checks the pool again at eruption. Heal Matrix shares one recharge timer across both casts.',
  ),
}
