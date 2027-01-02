import { generationLimit } from './endgame.js'
import { seedCount, survivorCount } from './endgame-candidates.js'
import { fightsPerPair } from './tournament-engine.js'
import { fightRecord, showHeroScores } from './tournament-ranking.js'

const score = (wins, draws, played) => (100 * (wins + draws / 2)) / played
const count = (n) => n.toLocaleString('en')

// Surviving builds keep the scores they earned against the entire field.
// Only their display order changes when the field is cut to ten per hero.
export function endgameLeaders(db, { groups, rows, leaders, doubleKOs, validation }) {
  const againstLeaders = (groups.length - 1) * fightsPerPair
  const played = seedCount * againstLeaders
  return groups.map((group, h) => {
    const hero = db.heroes.get(group[0].player.hero)
    if (!hero) throw new Error('These endgame standings use a different roster.')
    const builds = group.map(({ player, name }, rank) => {
      const index = rank * groups.length + h
      const [wins, draws] = rows[index]
      const points = score(wins, draws, played)
      const build = { index, player, name, rank: rank + 1, wins, draws, played, points }
      if (!leaders) return build
      const [leaderWins, leaderDraws] = leaders[index]
      build.leaders = {
        wins: leaderWins,
        draws: leaderDraws,
        played: againstLeaders,
        points: score(leaderWins, leaderDraws, againstLeaders),
      }
      // A double knockout is a draw, an elimination and a death for each build.
      build.eliminations = wins + doubleKOs[index]
      build.survivals = wins + draws - doubleKOs[index]
      if (rank === 0 && validation[h]) {
        const [challenger, returning] = validation[h]
        build.validation = {
          confirmed: challenger > returning,
          challenger: (100 * challenger) / (2 * againstLeaders),
          returning: (100 * returning) / (2 * againstLeaders),
        }
      }
      return build
    })
    return { hero, rows: builds }
  })
}

export function endgameStats({ played, eliminations, survivals, leaders, validation }) {
  const rate = (n) =>
    `${((100 * n) / played).toFixed(1)}%<span class="save-meta">${count(n)} of ${count(played)}</span>`
  const stats = `<dl class="endgame-stats">
    <div><dt>Eliminations</dt><dd>${rate(eliminations)}</dd></div>
    <div><dt>Survival</dt><dd>${rate(survivals)}</dd></div>
    <div><dt>Score vs #1 builds</dt><dd>${leaders.points.toFixed(1)}%<span class="save-meta">${fightRecord(leaders)}</span></dd></div>
  </dl>`
  if (!validation) return stats
  const { confirmed, challenger, returning } = validation
  return `${stats}<p class="save-meta"><strong>Improvement ${confirmed ? 'confirmed' : 'unconfirmed'}</strong>
    <br>${count(leaders.played)} fresh duels per build vs the same #1s
    <br>New build ${challenger.toFixed(1)}% · Best returning build ${returning.toFixed(1)}%</p>`
}

export function showEndgame(db, root, publication, preview, trial) {
  const { generation, history, leaders } = publication
  const groups = endgameLeaders(db, publication)
  const heroes = groups.length
  const games = count(groups[0].rows[0].played)
  const recent = history.at(-1)
  root.innerHTML = `<div class="endgame-standings">
    <div class="save-current">
      <strong data-endgame-status>Endgame · Generation ${generation} of ${generationLimit}</strong>
      <p>${generation ? `${recent.improved} of ${heroes} heroes improved` : 'Initial field'} · ${games} fights per build</p>
    </div>
    <p class="save-meta">Each level 18 build faced all ${seedCount} builds of every other hero. Scores show the share of points earned this generation. Wins count one point, draws half. Goal rankings are a separate search.</p>
    ${
      leaders
        ? `<details class="endgame-rules">
      <summary>How Endgame duels work</summary>
      <p class="save-meta">Each pairing has ${fightsPerPair} duels. If both heroes survive the first 20s, they take a 10s break, then fight for up to 20s more. Health and mana carry over and regenerate. Ongoing effects and cooldowns continue. Damage can delay out-of-combat bonuses or end the duel during the break.</p>
      <p class="save-meta">The sole survivor wins. If both survive, they draw regardless of health. A double knockout counts as a draw and an elimination for each hero. Neither survives.</p>
      <p class="save-meta">Eliminations and survival cover all ${games} fights. Score vs #1 builds counts only the duels against the top build of each opposing hero this generation.</p>
    </details>`
        : ''
    }
    <details class="round-history">
      <summary>Improvements by generation</summary>
      <p class="save-meta">Each hero keeps its best ${survivorCount} builds and tests ${seedCount - survivorCount} new ones. ${leaders ? 'The top three builds take turns supplying item and draft variations. At least two challengers come from fresh shop draws.' : 'A hero improves when a new build beats its best returning build against the same opponents.'}</p>
      ${leaders ? `<p class="save-meta">When a challenger takes first place, it and the best returning build each fight ${fightsPerPair} fresh duels against every other hero’s #1 build. Only a higher score for the challenger confirms an improvement. These duels leave the standings unchanged.</p>` : ''}
      <ul>${history
        .toReversed()
        .map(
          ({ generation, improved }) =>
            `<li>Generation ${generation}<b>${generation ? `${improved} of ${heroes}` : 'Baseline'}</b></li>`,
        )
        .join('')}</ul>
    </details>
    <p class="save-meta">Heroes rank by their best score. Select a hero to see its top ${survivorCount} builds.</p>
  </div>`
  showHeroScores(root.firstElementChild, groups, preview, trial, leaders ? endgameStats : undefined)
}
