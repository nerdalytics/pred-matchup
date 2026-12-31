import { seedCount, survivorCount } from './endgame-candidates.js'
import { generationLimit } from './endgame.js'
import { fightsPerPair } from './tournament-engine.js'
import { showHeroScores } from './tournament-ranking.js'

// Surviving builds keep the scores they earned against the entire field.
// Only their display order changes when the field is cut to ten per hero.
export function endgameLeaders(db, { groups, rows }) {
  const played = seedCount * (groups.length - 1) * fightsPerPair
  return groups.map((group, h) => {
    const hero = db.heroes.get(group[0].player.hero)
    if (!hero) throw new Error('These endgame standings use a different roster.')
    const builds = group.map(({ player, name }, rank) => {
      const index = rank * groups.length + h
      const [wins, draws] = rows[index]
      const points = (100 * (wins + draws / 2)) / played
      return { index, player, name, rank: rank + 1, wins, draws, played, points }
    })
    return { hero, rows: builds }
  })
}

export function showEndgame(db, root, publication, preview, trial) {
  const { generation, history } = publication
  const groups = endgameLeaders(db, publication)
  const heroes = groups.length
  const games = groups[0].rows[0].played.toLocaleString('en')
  const recent = history.at(-1)
  root.innerHTML = `<div class="endgame-standings">
    <div class="save-current">
      <strong data-endgame-status>Endgame · Generation ${generation} of ${generationLimit}</strong>
      <p>${generation ? `${recent.improved} of ${heroes} heroes improved` : 'Initial field'} · ${games} fights per build</p>
    </div>
    <p class="save-meta">Each level 18 build faced all ${seedCount} builds of every other hero. Scores cover this generation only. Wins count one point, draws half.</p>
    <details class="round-history">
      <summary>Improvements by generation</summary>
      <p class="save-meta">Each hero keeps its best ${survivorCount} builds and tests ${seedCount - survivorCount} new ones. A hero improves when a new build beats its best returning build against the same opponents.</p>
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
  showHeroScores(root.firstElementChild, groups, preview, trial)
}
