import { blessingCoverage } from './blessing-catalog.js'

// A timed rule can cover part of an augment. Other augments contribute
// through the build calculator, or are explicitly outside this simulation.
const timedNotes = {
  'tyrant-of-thorns':
    'Royal Flourish gets the shorter cooldown and loses its mesmerize. The fight omits the speed boost and Adele triggering her own Thorns.',
  'court-of-roses':
    'Iron Rose automatically protects the nearest eligible ally for 5s. It cuts physical and magical damage by 20% and adds vines at 75% damage. The current ally range is unclear, so the model sets no distance limit between allies.',
  'seeds-of-dominion':
    'A landed Imperial Lash refunds 10% of its cooldown and plants a 4s thornbush. It slows enemies by 10% and deals 2 true damage per 35 units traveled.',
  'roar-of-torment': 'Consume pushes without biting. Roar adds 275% to each tick for 3.75× normal damage.',
  'mana-catalyst':
    'Mana returns from hero HP lost, capped at maximum mana. Damage absorbed by shields gives no refund.',
  'arcane-engine':
    'Ability damage grants 1.75% movement speed per stack. One 0.15s timer covers all targets. The model refreshes all stacks for 1.5s unless a count is entered.',
  'infinite-obliteration':
    'The ultimate ignores the normal range limit and slows for 1.5s. It rolls each shot against one target without modeling the faster projectile.',
  'glacial-thorns':
    'Crystals damage and root enemies within 150 units at the start of the charge. The fight omits collisions along the wall.',
  'frozen-fury':
    'Attack speed rises during Frost Storm after four damaging hits. A manually enabled bonus replaces the timed check.',
  hypothermia:
    'Boreal Sweep refreshes both armor cuts and the attack speed penalty for 3s. Fixed attack intervals bypass the speed penalty.',
  'frenzied-fighter':
    'Below 35% health, Berserk refreshes every simulation step. Its bonuses can linger for 7s after Bayle recovers.',
  'apex-hunter':
    'Each swipe checks for health below 20% unless the bonus is forced on. A qualifying swipe deals 70% extra damage.',
  'bolster-bearicade':
    'Both armors rise by 15% at four live canisters. The model shares their 5s expiry. The manual switch forces the bonus.',
  'savage-shred':
    'After a hit consumes the mark, physical armor falls 35% for 5s against the team. A full shield prevents consumption. The manual preview applies to Boris from the start.',
  'blood-well':
    'Takedowns leave a pool for 120s at the defeated hero’s position. Within an estimated 250 units, Countess consumes one of 18 charges every 0.25s for health and mana.',
  'shadow-echo':
    'The return repeats damage within 350 units of the departure point. Countess only tries to return at 35% health or less.',
  'sanguine-slash':
    'Blade Siphon boosts damage and healing when exactly one enemy hero is within 550 units of Countess. Minions never affect isolation.',
  'combo-crunch':
    'Cross Crunch must damage health. Each empowered hit grants 7.5% total attack speed, up to four stacks. The model refreshes all stacks for 3s unless a count is entered.',
  'lunge-crunch':
    'Forward Crunch can reach 1,035 units. The dash follows a straight line to one target and ignores obstacles.',
  'falcon-crunch':
    'Empowered Right Crunch hits 20% harder. The cooldown penalty requires an airborne cast, which normal fight decisions skip. Launch height is omitted.',
  'nothin-but-net':
    'Stasis Bomb adds 2 magical power per hero who loses health, after the explosion. Earlier hits can be entered separately. Gold spending is omitted.',
  'photon-efficiency':
    'Photon Disruptor gets bonus damage and one cooldown refund per damaging cast. All targets along the line share one aim roll.',
  'polarity-strike':
    'Ion Strike grants 3.5s shields within 485 units of its chosen center. A preferred ally can move the center and exclude Dekker from the shields.',
  'bring-the-boom':
    'Rad Rounds splashes 60% of the explosion within 600 units. The target must still be alive when the stacks detonate.',
  'kinetic-waltz':
    'Melee Axiom Strike trades damage for a shorter cooldown and grants speed on damage. Auto can switch between stances.',
  'focal-lens':
    'Ranged Tachyon Lance refunds cooldown and refreshes a single 4s armor cut on damage. Auto can switch between stances.',
  'limit-break-echo':
    'Limit Break resets basic abilities in the selected stance. The other stance keeps its remaining cooldowns.',
  'smog-therapy':
    'Allies still in the estimated 350-unit gas cloud receive one tenth of the heal every 0.3s for 3s.',
  libellus:
    'Each cast stores a tome for 5s. The model assumes one tome per landed basic, oldest first, up to two stored. Hero hits refund 1s on running basic abilities.',
  'book-buddy':
    'A miss starts 300 units beyond the aim point. The tome chases at Faith’s base speed. Reveal and wall bounces are omitted.',
  'ichorous-glaive':
    'Hero kills restore 4% of missing health, or 35% for Earth Shatter executions. Assists grant no healing. The fight has no minions.',
  'auto-lock-amp':
    'The droid moves 20% faster and checks for a nearby target every 0.5s. Its starting speed is estimated from Gadget’s movement speed.',
  'event-horizon':
    'The aimed hero gets Cosmic Rift’s center bonus. Other enemies in the area take the ordinary hit.',
  'badlands-belch':
    'The final Inferno blast adds missing-health damage to enemies still in range. The extra knockback is omitted.',
  'blast-zone':
    'Sticky Mine uses a 35% larger blast and grants three FDA stacks on empowerment. The model assumes a 350-unit base radius.',
  'abyssal-mantle':
    'Casting Black Hole grants a 4s shield immediately. Its timer runs independently of the channel and ignores flight height.',
  'infinite-impact':
    'Void Breach ignores its normal range limit. One aim roll covers the whole impact area without projectile travel or terrain checks.',
  'tainted-oath':
    'The empowered attack halves healing for 4.5s on its main target. Nearby enemies take splash damage without the healing penalty.',
  'imperial-soul':
    'Stone Forged Soul gains damage and a 660-unit radius. The model checks nearby heroes once after 2.5s in stone form.',
  'imperial-duelist':
    'A basic marks its target for 3s after impact. Feng Mao deals 5% more and takes 5% less against that hero. The model excludes true damage. The preview switch forces the mark.',
  'close-cut':
    'Make Way checks the nearest enemy within 550 units every 0.5s. A manually enabled damage bonus overrides that check.',
  'system-restore':
    'The first spell blocked by Energy Shield grants a missing-health heal and 20% movement speed that fades over 2s. A miss does not trigger it.',
  'instant-reload':
    'GTFO executes below 5% health. Killing its target with the orb or an immediate effect such as Combustion opens an 8s recast window. The fight omits projectile interception.',
  'reboot-exe':
    'Pulsefire detonations refund 25% of remaining basic ability cooldowns. There are no non-hero targets for the smaller refund.',
  'red-mist':
    'Each bleeding enemy hero within 1,800 units adds attack speed unless a count is entered. The fight has no camp leaders.',
  'lust-for-blood':
    'At six active bleeds, healing follows patch 1.13.2’s 5–13.5% range. The community tooltip caps it at 11.3%.',
  'sniper-shells':
    'Each connected shot grants 4% total attack speed and 1.5% omnivamp after impact. The model refreshes all five possible stacks for 4.5s unless a count is entered.',
  'blast-off':
    'Land Mine uses the shorter cooldown and pushes targets 715 units. Travel ignores walls and vertical drops.',
  'combat-thrusters':
    'Make It Rain applies rank-based movement speed during its 4s hover. The fight tracks horizontal travel only.',
  'hold-this':
    'Each previous hero hit and each damaging direct Molotov hit adds 5 to later explosions. Extra heroes caught in the blast are omitted.',
  'turret-maniac':
    'Up to four turrets can fire. Enemies cannot attack them, so the health penalty has no effect.',
  'the-gloom':
    'The bubble grows over 3s. Camouflage covers allies inside at cast time for at most 0.75s and skips later arrivals.',
  undertow:
    'A damaging Narcosis refunds 1.5s and pulls one suspended hero. The model uses the victim’s movement speed for the pull.',
  'neverending-chase':
    'Damaging basics and ability hits refund 3% of Winter’s Pursuit’s remaining cooldown. Camp leaders are absent.',
  'relentless-hunt':
    'Razorstorm rolls critical hits and adds up to ten strikes from build attack speed. The model omits Rimeglass armor in every build.',
  'last-winter':
    'Frostfall speeds allies in the zone at cast time. The landing shield counts heroes who lost health in a 550-unit radius.',
  'critical-override':
    'Ability hits roll critical strikes individually. The fight subtracts 35 percentage points from the critical damage multiplier.',
  'execution-mandate':
    'Takedowns refund 40% of each basic ability’s remaining cooldown. The model counts damage assists from the previous 5s.',
  'deadly-finesse':
    'Hero damage restores 20 mana and refunds the tooltip’s 1.25s. Patch 1.12.4 lists 1.5s. Minion kills are omitted.',
  'feral-ambush':
    'Ambush can reach 1,265 units. A successful leap places Khaimera at the target immediately without terrain checks.',
  'lane-lurker':
    'Rage regeneration uses the level-based penalty. The fight has no minions to generate additional Rage.',
  'bringer-of-mercy':
    'Mercy costs 10 less mana. The model assumes HP loss triggers the 0.75s refund on all running abilities, including the ultimate. Full shields prevent it.',
  'siphoning-purge':
    'Purge heals from hero HP lost. The model splits its damage into ten equal pulses over 2.5s.',
  lenore:
    'Shadow Glide refreshes Nevermore. Raven damage uses the tooltip’s 30% physical power bonus. Patch 1.12 lists 20%.',
  'press-the-advantage':
    'Rally Points boost attack speed instead of healing on casts and takedowns. The model checks a 1,500-unit radius every 0.25s.',
  'pulsefire-rounds':
    'The model treats a burst as three simultaneous hits on one enemy. Each bullet applies 36% of the magical bonus. Item effects still resolve once per attack.',
  'devastating-bombs':
    'Void Bomb checks for one enemy hero within 420 units at each explosion. Minions never affect isolation.',
  'slayer-of-the-heavens':
    'Energized bolts gain 25% damage. A bolt that damages hero health refunds 0.625s per stack, once across all targets.',
  'ferocious-flight':
    'Each hero hit by Maco Fly grants extra shielding and removes 1.5s from the cooldown. Non-hero hits are outside the fight.',
  shatterbloom:
    'After the charged explosion, allies in the estimated 400-unit field receive a heal every 0.25s for 5s.',
  longshot:
    'Maco Sparkle scales with distance at cast time, reaching double damage at 2,000 units. The model omits projectile travel.',
  'cursed-infestation':
    'Hive gains 10% damage and range. The model uses basic attack range as its starting reach and one aim roll for the blast.',
  'ritual-of-death':
    'Curse heals on damage after a 1s channel. The 20s cooldown refund counts damage assists from the previous 5s.',
  'spirit-shred':
    'Dagger hits stack magical armor reduction up to five times. Each hit refreshes a shared 4s timer for all stacks on that target.',
  nightstalker:
    'Eclipse boosts movement for 4s by rank. The fight tracks horizontal movement without fog of war.',
  'justices-reach':
    'Charged shots gain range and pierce heroes within 100 units of the aim line. Secondary hits do not repeat item triggers.',
  'sting-operation':
    'Stores four traps instead of two. An enemy entering the estimated 180-unit radius after arming can trigger the trap once. Charges refill one at a time.',
  'circuit-reset':
    'Alacrity removes 1.5s from the recipient’s active ability cooldowns. The shield applies immediately without projectile travel.',
  'essence-nullifier':
    'Charged Serenity burns current mana for true damage. The model chooses a full charge only beyond 500 units.',
  sacrosanct:
    'Reversal casts learned Consecrated Ground at the ally’s starting position. The zone stays there and checks a 550-unit radius.',
  'ghost-in-the-machine':
    'Erase Vector dashes 450 units toward the target. During the next second Neon stays hidden and cannot act.',
  'nightmare-extractor':
    'Each cast removes 20% of Extract’s remaining cooldown. The tooltip does not specify which cooldown value to use.',
  'percussive-tear':
    'Drum hits that cost the target HP reduce both armors for 3s. Entered stacks take priority for Narbash’s own damage.',
  thonk:
    'Narbash gets the refund if he comes within basic attack range of the landing point. He never detours to retrieve it.',
  'war-anthem':
    'The model halves both heals and adds power in healing stance only. Rank-five March grants 50 power in the export and 5 in the patch notes.',
  'psychic-support':
    'Each cast snapshots the linked ally’s missing mana and restores 12% over 3s. Overlapping restores stack.',
  'kindred-surge':
    'Hyperflux uses each recipient’s max HP at cast time. The extra speed fades evenly over 8s, even if the link breaks.',
  'final-flash':
    'Energy Lance checks one target within 1,610 units ten times. Other heroes cannot intercept the beam.',
  'rock-awe':
    'A thrown boulder scales with distance to the first hero it hits, up to double damage at 4,000 units. Shattering it on a Pounce landing grants no distance bonus.',
  'the-rumbling':
    'Each cast costs 5 extra mana and slows Rampage by 60% for 0.8s. Either pulse can reset Rumble on HP damage within an estimated 500 units.',
  'tiny-titan':
    'The attack speed and damage vulnerability last 10s. Shrinking has no effect on collision or aim.',
  communion:
    'Mortal Coil loses its execute. Allies heal from damage to enemies marked by a pulse while those enemies remain within 600 units of the center.',
  netherward:
    'Renna gets a 2s shield on cast, even if every Soulfire hit misses. Each hit rolls aim separately.',
  'hellfire-blast':
    'Every fourth round gets the bonus if it lands. Misses spend a round. Reload timing is simplified.',
  'wardens-leash':
    'Riplash can rescue your chosen teammate within 1,925 units. An enemy can intercept the hook. A successful rescue refunds 60% of its cost and cooldown.',
  'wanton-warden':
    'Each hit that leaves Riktor alive starts a separate 5s recovery based on HP lost. Damage absorbed by shields adds nothing.',
  'scarlet-dawn':
    'Qualifying hits refund part of the remaining cooldown. Each Minueta stab can trigger a refund. Camp leaders are absent.',
  'crushing-descent':
    'Ascend assumes a 0.375s dive and 450-unit impact radius. Only enemies losing HP can be stunned for 0.2s before tenacity.',
  'vital-resonance':
    'Collect a visage within 10s to heal for 170% of physical power and refund 65% of remaining basic ability cooldowns. Pickup uses melee reach and activates learned Heresy for free.',
  'wrath-unleashed':
    'Each damaging basic, Heaven’s Fury strike or Chastise grants 0.75% attack speed for 3s. Multiple on-hit effects count as one contact. Entered stacks stay fixed.',
  'unholy-pursuit':
    'Phantom Rush grants one extra Soul per hero damaged. New Souls grant health and can unlock tiers during combat. Colossal Blow refreshes the dash on hero contact.',
  gravebreaker:
    'Knockback uses 425 units of reach as the estimated base distance, then applies the Soul tier bonus. The fight omits damage to structures.',
  'grim-harvest':
    'Siphon checks for less than 6% HP after damage. The execute deals remaining HP as true damage, which shields can absorb.',
  encore:
    'A lethal wolf hit resets All-Kill unless a revival is pending. A teammate’s killing blow does not trigger the reset.',
  'atomised-artillery':
    'After a 0.6s windup, three orbs fire 0.65s apart. Each can hit a different hero. The simulation treats the whole volley as buffered.',
  'assault-mk-ii':
    'Hover lasts 4.25s and missiles fire in pairs. During Hypercharge the model estimates their interval from bonus attack speed.',
  'plasma-barrage':
    'The refund follows an unblocked attachment. After 0.75s the explosion checks missing HP for each hero within an assumed 350 units.',
  'endless-hunt':
    'Each kill or assist resets basic abilities and adds 1 physical penetration. The model counts damage assists within 5s and applies the reset before item refunds.',
  'inner-fury':
    'Inner Fire gains range and two volleys. A 600-unit area around the target stands in for separate side-arrow paths.',
  'adaptive-force':
    'Force Shield has a second charge. The model uses 30% of the estimated wall width and waits for the first wall to expire.',
  'colossal-crash':
    'Shield Slam reaches 1,430 units and hits within 770 after a 1s flight. The model assumes a 200-unit push.',
  'iron-resolve':
    'Wild Rush reduces incoming damage for a fixed 1.25s charge. Early release is omitted and true damage bypasses the reduction.',
  'hersirs-will':
    'Terra starts the ultimate at five stacks and gains one every 0.5s. Extra stacks at the cap are lost.',
  'verdant-embrace':
    'Untamed Growth heals allies in the estimated 400-unit patch every 0.5s and repeats the heal on explosion.',
  'natural-infusion':
    'Harvest Nettles adds 10 haste per hero hit. The model refreshes all stacks for 6s. The next cast uses the new haste.',
  'wild-growth':
    'Bramble Patch gains 30% cast range based on the simulated attack range, with a minimum base of 1,200 units. The patch radius stays at 400.',
  'amplified-burst':
    'Vaporize checks the extra 15% reach on each hit. The cast still starts at ordinary range and the line ends at the target.',
  grenadier:
    'The three grenades recharge together on one timer. Rocket Dash restores one spent charge instantly.',
  'spray-n-pray':
    'Ventilate uses a second aim roll for spread except on the first and every fifth shot. Stray bullets cannot hit other heroes.',
  'rupturing-fangs':
    'Each of five blades checks missing HP again. The model applies the scaling bonus to the reduced damage and checks a 350-unit area.',
  'vein-splitter':
    'Grip picks nearby branches once and skips grounding. Branches keep taking reduced damage while the main link holds, even if they move away.',
  illusionist:
    'After 0.375s, allies within 800 units gain speed and camouflage. Hiding ends near the next ready attack or after 3s. Vision is omitted.',
  'masterful-mimicry':
    'Gain one Hair every 5.5s and one extra clone slot. Clones follow in a line and mirror landed basics within melee range. They cannot die independently.',
  'prosperous-path':
    'A Spirit kill restores 2.5% of missing health. Assists grant no healing. Body gold and minion kills are outside the fight.',
  'energy-transfer':
    'Only reflected ranged basics grant the shield. The model holds the speed bonus at 20% for 2s without simulating its fade.',
  'storm-of-salvation':
    'Windburn lasts 7s. The build shows the missing-health heal, but the fight omits that heal on each hit.',
  'soul-weaver':
    'Soulstorm fixes its damage reduction from the heroes in reach on the opening hit check. Later arrivals do not increase it.',
  'hallowed-reverberation':
    'Up to four bounces seek different heroes within 1,000 units of each impact. Bounces do not repeat item on-hit effects.',
  'ephemeral-surge':
    'A destroyed spirit restores mana and grants fading speed. Only Yurei’s area hits damage spirits, using the host’s damage after armor.',
  'disc-of-demise':
    'Ricochet bounces to the nearest new hero in one tick. Hits share the first aim roll and each refunds 12% of the remaining cooldown.',
  'heal-matrix':
    'The first reduced Infuse leaves a second cast ready. Both charges use the first cast’s recharge timer.',
  'master-of-spears':
    'At up to 550 units Zarus thrusts. Throwing takes 50% longer to recharge than a thrust. The manual choice only changes the preview.',
  'flow-state':
    'Evade starts with a 15% shorter cooldown and resets on a takedown. The model counts damage assists within 5s.',
  'terminal-treatment':
    'Refibrillator uses missing HP just after the basic hit. The bonus stays fixed over the 3s burn.',
}
export const timedAugments = new Set(Object.keys(timedNotes))
const excluded = {
  'death-from-above': 'No surface traversal or wall follow-up.',
  'seismic-smash': 'The launch and stun have no verified duration.',
  eureka:
    'No FDA level-up or vertical jump model. Patch 1.12 lists 65% more jump height at 500 stacks. The tooltip lists 60%.',
  'chieftains-blink': 'Blink is available once in this fight.',
  'dreadful-roots': 'No vine collision with terrain.',
  quickdraw: 'Reload timing and jump height are omitted.',
  'snipers-bounty': 'Gold does not change the current fight.',
  'from-up-high': 'No vertical drop distance model.',
}

// These notes also identify conflicting or incomplete source values. Keep
// the review with the rule, even when it only affects a build calculation.
const sourceIssues = new Set([
  'axe-retrieval',
  'libellus',
  'court-of-roses',
  'lust-for-blood',
  'deadly-finesse',
  'bringer-of-mercy',
  'endless-hunt',
  'lenore',
  'nightmare-extractor',
  'war-anthem',
  'seismic-smash',
  'eureka',
  'heavy-metal',
  'crescendo',
])

const buildNotes = {
  'axe-retrieval':
    'Highland Hurl deals 20% more damage. The fight omits the axe pickup. The 45% refund could use the full or remaining cooldown.',
  'heavy-metal': 'Uses 8% of both total armors. Patch 1.19 specifies bonus physical armor instead.',
  crescendo:
    'The build adds 35% magical power and 25% bonus physical power on the final strike. The tooltip lists 30% for the physical ratio. The fight omits the extra strike damage.',
}

export function augmentCoverage(entry) {
  const review = augmentReview(entry)
  return review && sourceIssues.has(entry.id) ? { ...review, sourceGap: true } : review
}

function augmentReview(entry) {
  if (timedAugments.has(entry.id))
    return {
      status: 'partial',
      note: timedNotes[entry.id],
    }
  if (entry.rules?.length) {
    const rules = entry.rules
    const note =
      buildNotes[entry.id] ??
      (rules.some((r) => r.conditional)
        ? 'Uses the active effects you entered. The fight does not switch this bonus on automatically.'
        : rules.some((r) => r.perStack != null || r.multiplierPerStack != null)
          ? 'Uses the stack count you entered. The fight does not earn more stacks.'
          : rules.some((r) => r.extra)
            ? 'The build lists the extra value per event. It does not automatically fire in combat.'
            : 'Applies the listed build modifiers before combat. Other effects in the description may be missing.')
    return { status: 'stats', note }
  }
  if (excluded[entry.id]) return { status: 'unmodeled', note: excluded[entry.id] }
}

export function timedChoice(id) {
  const status = blessingCoverage[id]?.status
  return status === 'modeled' || status === 'partial' || timedAugments.has(id)
}
