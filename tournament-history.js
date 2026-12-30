import { readBody } from './published-rounds.js'
import { buildTitle } from './tournament-labels.js'
import { esc, selected } from './ui.js'

const modes = { all: 'Every build', fit: 'Hero fit', profiles: 'Nine profiles', overall: 'Overall' }
export const historyLimit = 2 * 1024 * 1024

// Historical rows are display text and final scores. They need no live
// catalogue, simulation engine, player objects or access to saved runs.
export function checkHistory(file, balance) {
  const count = file?.all?.length
  const label = (value) => typeof value === 'string' && value.length > 0 && value.length <= 512
  const valid = (row) =>
    [row?.hero, row?.build, row?.items, row?.draft].every(label) &&
    Number.isFinite(row.score) &&
    row.score >= 0 &&
    row.score <= 100
  if (
    file?.version !== 1 ||
    typeof balance !== 'string' ||
    !/^[a-f0-9]{64}$/.test(balance) ||
    file.balance !== balance ||
    !Number.isSafeInteger(file.rounds) ||
    file.rounds < 1 ||
    !Number.isSafeInteger(file.seconds) ||
    file.seconds < 1 ||
    !Number.isSafeInteger(file.generations) ||
    file.generations < 1 ||
    !count ||
    count < 2 ||
    count > 512 ||
    Object.keys(modes).some(
      (key) => !Array.isArray(file[key]) || file[key].length !== count || !file[key].every(valid),
    )
  )
    throw new Error('Invalid historical standings.')
  return file
}

function standings(root, file, mode) {
  root.innerHTML = `<div class="build-ranking">
    <strong data-history-status>Previous standings · Read only</strong>
    <p class="save-meta">These builds used an earlier balance or simulation. Each hero’s best result appears below. Current tournaments and suggestions do not use these scores.</p>
    <div class="save-tools">${Object.entries(modes)
      .map(
        ([id, name]) =>
          `<button class="secondary" data-history-mode="${id}" ${selected(id === mode)}>${name}</button>`,
      )
      .join('')}</div>
    <p class="save-meta">${file.seconds}s duels · ${mode === 'all' ? `${file.rounds} rounds` : mode === 'overall' ? `${file.generations} generations · Final score out of 100` : 'Complete pool'}</p>
    ${file[mode]
      .map(
        (row) => `<details>
      <summary>${esc(row.hero)}<b>${row.score.toFixed(1)}${mode === 'overall' ? '' : '%'}</b></summary>
      <div class="save-card"><strong>${buildTitle(row.build)}</strong>
        <span>${esc(row.items)}</span><span class="save-meta">${esc(row.draft)}</span></div>
    </details>`,
      )
      .join('')}
  </div>`
  for (const button of root.querySelectorAll('[data-history-mode]')) {
    button.onclick = () => {
      standings(root, file, button.dataset.historyMode)
      root.querySelector('[aria-pressed=true]').focus({ preventScroll: true })
    }
  }
}

export function offerHistory(root, balance, mode, signal) {
  root.innerHTML = `<p class="save-meta" role="status">The published tournament used an earlier balance or simulation.</p>
    <button class="secondary" data-open-history>View previous standings</button>`
  const button = root.querySelector('button')
  button.onclick = async () => {
    button.disabled = true
    try {
      const url = new URL('./data/tournament-history.json', import.meta.url)
      const response = await fetch(url, {
        cache: 'no-cache',
        signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      })
      const blob = await readBody(response, historyLimit)
      if (!blob) throw new Error('Missing historical standings.')
      const file = checkHistory(JSON.parse(await blob.text()), balance)
      if (!signal.aborted && root.isConnected) standings(root, file, mode)
    } catch {
      if (signal.aborted || !root.isConnected) return
      root.querySelector('[role=status]').textContent = 'Previous standings are unavailable.'
      button.disabled = false
    }
  }
}
