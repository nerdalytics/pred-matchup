import { draftTurn, rounds } from './ranked.js'
import { selected } from './ui.js'

export function rankedOrder(m) {
  if (m.mode !== 'Ranked') return ''
  const { overall, ourWindow, bans, locks, next, ourTurn, yourTurn } = draftTurn(m)
  let hint
  if (locks === 10) hint = 'All heroes picked'
  else if (!m.firstPick) hint = 'Choose your side'
  else if (!locks && bans < 4) hint = `${bans}/4 bans · 2 per team`
  else if (next == null) hint = 'Check for missing picks'
  else if (yourTurn) hint = 'Your turn to pick'
  else hint = ourTurn ? 'Your team picks next' : 'Enemy team picks next'

  return `<section class="pick-order" aria-label="Ranked draft order">
    <div role="group" aria-label="Your side">
      <small>Your side</small>
      <button data-first-pick="us" ${selected(m.firstPick === 'us')}>Dawn</button>
      <button data-first-pick="them" ${selected(m.firstPick === 'them')}>Dusk</button>
    </div>
    <ol aria-label="Overall pick numbers">${rounds
      .map((picks, i) => {
        const side = i % 2 ? 'Dusk' : 'Dawn'
        return `<li data-side="${side}" ${next === i ? 'aria-current="step"' : ''} ${ourWindow === i ? 'class="my-turn"' : ''}>${side}<b>${picks.join('–')}</b></li>`
      })
      .join('')}</ol>
    <p role="status" ${yourTurn ? 'class="picking"' : ''}><span>${hint}</span>${overall ? `<strong>Your pick · #${overall}</strong>` : ''}</p>
  </section>`
}
