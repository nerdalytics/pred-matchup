import { buildLabel, goalLabels } from './ranking-labels.js'
import { evolutionResults, readEvolutionResults } from './evolution.js'
import { chooseEvolution, showEvolution } from './evolution-view.js'
import { openRounds } from './published-rounds.js'
import { openRankings } from './published-rankings.js'
import { offerHistory } from './tournament-history.js'
import { showRanking } from './tournament-ranking.js'
import { fightsPerPair } from './tournament-engine.js'
import { makeResults, maxBytes, publishedResults, readResults, resultsBlob } from './tournament-results.js'
import { sharedRounds, sharedSeconds, unpackPairs } from './tournament-checkpoint.js'
import { evolvedThrough } from './tournament-depths.js'
import { sharedUpdate, updateDepth } from './tournament-update.js'
import { startHelpers } from './tournament-helpers.js'
import { createRun } from './tournament-run.js'
import { balanceKey, pairLimit, tournamentStore } from './tournament-store.js'
import { art, esc, selected } from './ui.js'

const pools = {
  all: [
    'Every build',
    'Explore each hero’s item synergies, then evolve the strongest builds. After the evolved rounds, keep searching all roles, items, crests and draft choices.',
  ],
  profiles: [
    'Nine profiles',
    'Test distinct quick builds for all nine profiles in each hero’s first listed role.',
  ],
  fit: ['Hero fit', 'One quick build per hero. The shortest complete comparison.'],
}
const num = (n) => n.toLocaleString('en')
const score = (n) => `${n.toFixed(1)}%`
const pauseButton = '<button class="secondary" data-pause>Pause</button>'
const discardButton = '<button class="secondary" data-discard>Discard run</button>'
const warning =
  'The full search is too large to finish on a phone or desktop. Each round adds one build per hero. Choose Finish one round to pause automatically. Storage use grows with each round.'

function phase(round, evolved) {
  if (round <= 9) return 'Profiles'
  if (round <= 20) return 'Exploration'
  if (round > evolvedThrough) return 'Remaining builds'
  if (evolved === null && round > sharedRounds) return 'Additional builds'
  if (round <= (evolved ?? sharedRounds)) return `Generation ${Math.ceil(round / 10) - 2}`
  return 'Remaining builds'
}

function results(db, root, engine, progress, preview, trial) {
  const groups = new Map()
  for (const row of engine.standings(progress.state)) {
    if (!row.played) continue
    const { player } = engine.entrant(row.index)
    if (!groups.has(player.hero)) groups.set(player.hero, [])
    groups.get(player.hero).push(row)
  }
  if (!groups.size) return
  const sorted = [...groups]
    .map(([hero, rows]) => ({
      hero: db.heroes.get(hero),
      rows: rows.sort((a, b) => b.points - a.points || b.opponents - a.opponents || a.index - b.index),
    }))
    .sort((a, b) => b.rows[0].points - a.rows[0].points)
  root.innerHTML = `<label class="search"><input type="search" aria-label="Find a hero" placeholder="Find a hero"></label>
    <p class="save-meta">Wins score one point, draws half. Each opposing hero carries equal weight. Open a hero to review its builds.</p>
    ${sorted.map(({ hero, rows }) => `<details><summary>${art(hero, 'hero')}${esc(hero.name)} <b>${score(rows[0].points)}</b></summary><div></div></details>`).join('')}`
  const cards = [...root.querySelectorAll('details')]
  cards.forEach((card, i) => {
    card.ontoggle = () => {
      if (!card.open || card.querySelector('button')) return
      card.querySelector('div').innerHTML = sorted[i].rows
        .map((row) => {
          const { player, name } = engine.entrant(row.index)
          return `<div class="save-card">
          <span class="save-title">${score(row.points)} · ${esc(buildLabel(name))}</span>
          <span>${num(row.wins)} wins · ${num(row.draws)} draws · ${num(row.played)} fights · ${row.opponents} opponents</span>
          ${preview(player)}
          <button class="primary" data-trial-build="${row.index}">Try in Heroes</button>
        </div>`
        })
        .join('')
    }
  })
  root.querySelector('input').oninput = (e) => {
    const term = e.target.value.trim().toLowerCase()
    cards.forEach((card, i) => {
      card.hidden = !sorted[i].hero.name.toLowerCase().includes(term)
    })
  }
  root.onclick = (e) => {
    const button = e.target.closest('[data-trial-build]')
    if (button) trial(engine.entrant(Number(button.dataset.trialBuild)).player)
  }
}

export function showTournament(db, seconds, dialog, open, head, back, preview, trial) {
  open(`${head('Build tournament')}<div class="saves tournament">
    <button class="link" data-trial-back>‹ Saved builds &amp; matches</button>
    <p class="save-meta">80% aim · Auto Blink · Both teams kite</p>
    <div data-portable hidden>
      <div class="save-tools">
        <button class="secondary" data-published-results>Published rankings</button>
        <button class="secondary" data-import-button>Open results file</button>
        <input type="file" accept=".json,application/json" hidden data-import-results>
      </div>
      <p class="save-meta" data-cache-note></p>
    </div>
    <p class="loss" role="alert"></p>
    <div data-ranking></div>
    <div data-trial-body>Checking progress…</div>
    <div data-trial-results></div>
  </div>`)
  const root = dialog.querySelector('.tournament')
  const body = root.querySelector('[data-trial-body]')
  const table = root.querySelector('[data-trial-results]')
  const error = root.querySelector('[role=alert]')
  const alive = () => dialog.open && root.isConnected
  let loading,
    worker,
    helpers,
    manifest,
    progress,
    engine,
    balance,
    pending,
    mode = 'all'
  const portable = root.querySelector('[data-portable]')
  const ranking = root.querySelector('[data-ranking]')
  const fileInput = root.querySelector('[data-import-results]')
  const note = root.querySelector('[data-cache-note]')
  let imported,
    request,
    baseReused = 0
  function roundHistory(history, entrant, heroCount = db.heroes.size, evolved = sharedRounds) {
    const panel = document.createElement('details')
    panel.className = 'round-history'
    panel.innerHTML = `<summary>Improvements by round · ${num(history.length)}</summary>
    <p class="save-meta">How many heroes got a stronger build? Each new build must beat its hero’s best earlier build against the same opponents. Gains show percentage points.</p>`
    for (const { round, gains } of history.toReversed()) {
      const row = document.createElement(gains.length ? 'details' : 'div')
      const label = `Round ${round} · ${phase(round, evolved)}`
      if (!gains.length) {
        row.className = 'save-meta'
        row.textContent = `${label} · ${round === 1 ? 'Baseline' : 'No gains'}`
      } else {
        row.innerHTML = `<summary><span>${esc(label)}</span><b>${gains.length} of ${heroCount}</b></summary>`
        row.ontoggle = () => {
          if (!row.open || row.querySelector('details')) return
          const total = 2 * fightsPerPair * round * (heroCount - 1)
          for (const [index, previous, extra] of gains.toSorted((a, b) => b[2] - a[2])) {
            const current = entrant((round - 1) * heroCount + index)
            const prior = entrant((previous - 1) * heroCount + index)
            const hero = db.heroes.get(current.player.hero)
            const gain = ((100 * extra) / total).toLocaleString('en', { maximumSignificantDigits: 3 })
            const winner = document.createElement('details')
            winner.innerHTML = `<summary>${art(hero, 'hero')} ${esc(hero.name)} <b>+${gain}</b></summary>
            <p class="save-meta">Round ${esc(previous)} · ${esc(buildLabel(prior.name))} → Round ${esc(round)} · ${esc(buildLabel(current.name))}</p>`
            winner.ontoggle = () => {
              if (!winner.open || winner.querySelector('button')) return
              winner.insertAdjacentHTML(
                'beforeend',
                `<div class="save-card">${preview(current.player)}
              <button class="primary" data-try-gain>Try in Heroes</button></div>`,
              )
              winner.querySelector('[data-try-gain]').onclick = () => trial(current.player)
            }
            row.append(winner)
          }
        }
      }
      panel.append(row)
    }
    return panel
  }

  function leaveRanking() {
    request?.abort()
    error.textContent = ''
    ranking.replaceChildren()
    if (progress) summary()
    else choose()
  }
  function showResults() {
    portable.hidden = true
    body.replaceChildren()
    table.replaceChildren()
    ranking.innerHTML = '<button data-return-tournament class="link">‹ Back to tournament</button><div></div>'
    const back = ranking.querySelector('button')
    back.onclick = leaveRanking
    back.focus()
    return ranking.lastElementChild
  }
  async function localFile() {
    const checkpoint = progress
    const pairs = await tournamentStore(undefined, checkpoint.revision)
    if (manifest.mode === 'evolution') return evolutionResults(manifest, engine, checkpoint.state)
    return makeResults(manifest, engine, checkpoint.state, unpackPairs(engine, pairs, true))
  }
  async function openResults(source, download = false) {
    request?.abort()
    request = new AbortController()
    const { signal } = request
    error.textContent = ''
    try {
      let file, view
      if (source === 'published') {
        view = showResults()
        view.innerHTML = '<p role="status">Checking published rankings…</p>'
        let previous
        const catalog = await openRankings(db, balance, signal, (key) => {
          previous = key
        })
        if (signal.aborted || !alive()) return
        if (previous) return offerHistory(view, previous, 'overall', signal)
        if (catalog) return showEvolution(db, view, catalog, preview, trial, signal)
        file = await publishedResults()
      } else if (source === 'local') file = await localFile()
      else {
        if (source.size > maxBytes) throw new Error('Choose a results file under 64 MB.')
        file = JSON.parse(await source.text())
      }
      if (source === 'published' && file?.version === 3 && file.files)
        throw new Error('Choose a tournament pool to load shared rounds.')
      if (!file) throw new Error('No results have been published yet. Open an exported tournament JSON file.')
      if (signal.aborted || !alive() || worker) return
      const evolved = file.version === 2
      const report = evolved ? readEvolutionResults(db, file, balance) : readResults(db, file, balance)
      if (download) {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(resultsBlob(file))
        link.download = 'tournament-results.json'
        link.click()
        setTimeout(() => URL.revokeObjectURL(link.href), 30000)
        return
      }
      if (source !== 'local' && !evolved) {
        imported = file
        note.textContent =
          'Matching ' +
          report.seconds +
          's tournament duels will reuse these results while this window is open.'
      }
      const render = evolved ? showEvolution : showRanking
      const container = view ?? showResults()
      render(db, container, report, preview, trial)
      if (report.improvements?.length) {
        const entries = new Map(report.rows.map((row) => [row.index, row]))
        const through =
          source === 'local'
            ? Math.max(sharedRounds, manifest.groups[0].length)
            : file.version === 3 && file.parent
              ? report.improvements.length
              : null
        container.prepend(
          roundHistory(report.improvements, (index) => entries.get(index), db.heroes.size, through),
        )
      }
    } catch (reason) {
      if (signal.aborted || !alive()) return
      if (source === 'published') {
        ranking.lastElementChild.innerHTML = '<button class="secondary">Retry published rankings</button>'
        ranking.lastElementChild.querySelector('button').onclick = () => openResults('published')
      }
      error.textContent =
        reason instanceof SyntaxError ? 'Invalid JSON. Open a Pred Matchup results file.' : reason.message
    }
  }
  root.querySelector('[data-published-results]').onclick = () => openResults('published')
  root.querySelector('[data-import-button]').onclick = () => fileInput.click()
  fileInput.onchange = () => {
    const file = fileInput.files[0]
    fileInput.value = ''
    if (file) openResults(file)
  }
  function stop() {
    loading?.abort()
    loading = null
    helpers?.close()
    helpers = null
    worker?.terminate()
    worker = null
  }
  const life = new AbortController()
  function dispose() {
    request?.abort()
    stop()
    life.abort()
  }
  dialog.addEventListener('close', dispose, { signal: life.signal })
  window.addEventListener('pagehide', pause, { signal: life.signal })
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden && (worker || loading)) pause()
    },
    { signal: life.signal },
  )
  root.querySelector('[data-trial-back]').onclick = () => {
    dispose()
    back()
  }
  function fail(reason) {
    stop()
    if (!alive()) return
    error.textContent =
      reason?.message || 'Tournament paused. Check browser storage and reopen the tournament.'
    if (!progress) choose()
    else if (engine) summary()
  }

  function choose() {
    portable.hidden = false
    table.replaceChildren()
    body.innerHTML = `<button class="save-card" data-evolve><span class="save-title">Evolutionary search ›</span>Improve builds over several generations. Compare finalists in ten separate rankings.</button>
      <p>Or compare every hero with every other hero in level 18 duels at 30 minutes. Only stacking and evolving items keep their purchase slots. Saved builds stay separate.</p>
      ${Object.entries(pools)
        .map(
          ([id, [label, note]]) =>
            `<button class="save-card" data-pool="${id}" ${selected(id === mode)}><span class="save-title">${label}</span>${note}</button>`,
        )
        .join('')}
      <p class="save-meta">${mode === 'all' ? warning : 'Every pairing in this pool runs in both initiative orders at three farming rates.'}</p>
      <p>${seconds}s per duel · Standard potions and automatic skill ranks. Change the timer in In game before preparing.</p>
      ${seconds === sharedSeconds ? `<p class="save-meta">${mode === 'all' ? 'Load the latest shared rounds' : 'Load the complete standings'} from GitHub when available. Further fights run only when you start them.</p>` : ''}
      <button class="primary" data-prepare>${seconds === sharedSeconds ? 'Load results' : 'Prepare builds'}</button>
      <p class="save-meta">Review the fight count before starting. Closing or hiding the tournament pauses it. Progress stays in this browser.</p>`
    body.querySelector('[data-evolve]').onclick = () => {
      body.innerHTML = '<button class="link" data-back-pools>‹ All tournament modes</button><div></div>'
      body.querySelector('button').onclick = choose
      chooseEvolution(db, body.lastElementChild, seconds, (options) =>
        launch(true, false, { ...options, seconds }),
      )
    }
    for (const button of body.querySelectorAll('[data-pool]'))
      button.onclick = () => {
        mode = button.dataset.pool
        choose()
        body.querySelector('[aria-pressed=true]').focus({ preventScroll: true })
      }
    body.querySelector('[data-prepare]').onclick = () => preparePool()
  }

  function discard() {
    body.querySelector('.save-tools').innerHTML = `<p>Delete this tournament and its results?</p>
      <button class="secondary" data-keep>Keep</button><button class="secondary" data-confirm-discard>Delete tournament</button>`
    body.querySelector('[data-keep]').onclick = summary
    body.querySelector('[data-confirm-discard]').onclick = async (e) => {
      e.currentTarget.disabled = true
      try {
        await tournamentStore({ expected: progress.revision, discard: true })
        progress = manifest = engine = null
        if (!imported) note.textContent = ''
        error.textContent = ''
        choose()
      } catch (reason) {
        fail(reason)
      }
    }
  }

  function showProgress() {
    const { done, depth } = progress.state
    const row = body.querySelector('[data-trial-done]')
    const bar = body.querySelector('progress')
    row.dataset.trialDone = String(done)
    if (manifest.counterCount) {
      const completed = progress.state.index
      const { rankingCount, counterCount } = manifest
      const phase =
        completed < rankingCount
          ? `Finding winners · ${num(completed)} / ${num(rankingCount)} rankings complete`
          : `Counter · ${num(completed - rankingCount)} / ${num(counterCount)} matchups complete`
      body.querySelector('[data-counter-phase]').textContent = phase
    }
    if (engine?.through && done < manifest.total) {
      const before = engine.through(depth)
      const through = engine.through(depth + 1n)
      const remaining = through - done
      bar.max = Number(through - before)
      bar.value = Number(done - before)
      row.textContent = `${num(done)} pairings tested · ${num(depth)} full rounds`
      body.querySelector('[data-round-left]').textContent =
        `${num(remaining)} pairings left this round · ${num(remaining * BigInt(manifest.fightsPerPair))} fights`
    } else {
      bar.max = Number(manifest.total)
      bar.value = Number(done)
      row.textContent = `${num(done)} / ${num(manifest.total)} ${manifest.mode === 'evolution' ? 'evaluations' : 'pairings'}`
    }
  }

  function summary() {
    portable.hidden = Boolean(worker)
    const { done } = progress.state
    const { total, fightsPerPair, builds, mode: pool, fight } = manifest
    const full = pool === 'all'
    const complete = done === total
    const current = manifest.balance === balance
    const status = !current
      ? 'Balance or simulation changed'
      : complete
        ? 'Complete'
        : worker
          ? 'Running'
          : done
            ? 'Paused'
            : 'Ready'
    const rounds = full && current && !complete
    const start = `<button class="${rounds ? 'secondary' : 'primary'}" ${done ? 'data-resume' : 'data-start'}>${done ? 'Resume' : 'Start tournament'}</button>`
    const roundButton = rounds ? '<button data-next-round class="primary">Finish one round</button>' : ''
    const actions = worker ? pauseButton : (current && !complete ? roundButton + start : '') + discardButton
    if (pool === 'evolution') {
      const { hero, role, goal, opponent, generations } = manifest.settings
      const label = goal === 'all' ? 'All rankings' : goalLabels[goal]
      const versus = manifest.counterCount
        ? ` · ${opponent ? `vs ${db.heroes.get(opponent)?.name}` : 'All opponents'}`
        : ''
      const subject = hero === 'all' ? 'All heroes' : (db.heroes.get(hero)?.name ?? hero)
      const ready = current && !worker && progress.state.rows.length
      body.innerHTML = `<div class="save-current">
        <strong data-trial-status>${status}</strong>
        <p>Evolutionary search · ${esc(subject)} · ${esc(role === 'auto' ? 'First listed role' : role)}</p>
        <p>${esc(label + versus)} · ${num(generations)} generations · ${fight.seconds}s base</p>
        ${manifest.counterCount ? `<p>${num(manifest.counterCount)} counter matchups · ${num(manifest.rankingCount)} rankings</p><p data-counter-phase></p>` : ''}
        <progress aria-label="Search progress"></progress>
        <strong data-trial-done></strong>
        <p>${num(manifest.fights)} fights · Both initiative orders</p>
        <div class="save-tools">${actions}</div>
        ${ready ? '<button class="secondary" data-export-results>Export results</button>' : ''}
      </div>
      <p class="save-meta">${!current ? 'Discard this run and prepare a new search to use the current balance.' : complete ? 'Each ranking compares two challengers with Hero fit in fresh fights.' : 'Closing or hiding the tournament pauses it. Rankings appear after the finalists finish testing.'}</p>`
      table.replaceChildren()
      if (ready)
        showEvolution(
          db,
          table,
          readEvolutionResults(
            db,
            {
              version: 2,
              mode: 'evolution',
              balance,
              settings: manifest.settings,
              complete,
              rows: progress.state.rows,
              discoveries: progress.state.discoveries,
            },
            balance,
          ),
          preview,
          trial,
        )
    } else {
      const recorded = pairLimit(progress)
      const totals = full
        ? `<details class="trial-totals"><summary>Full search totals</summary>
          <p>${num(builds)} builds</p><p>${num(total)} pairings</p><p>${num(total * BigInt(fightsPerPair))} fights</p></details>`
        : `<p>${num(builds)} builds · ${num(total * fightsPerPair)} fights</p>`
      body.innerHTML = `<div class="save-current">
      <strong data-trial-status>${status}</strong>
      <p>${pools[pool][0]} · ${fight.seconds}s per duel · ${manifest.groups.length} heroes</p>
      <progress aria-label="${rounds ? 'Round' : 'Tournament'} progress"></progress>
      <strong data-trial-done></strong>
      ${rounds ? '<p data-round-left></p>' : ''}
      <p>${fightsPerPair} fights per pairing · Three farming rates · Both initiative orders</p>
      ${totals}
      ${manifest.shared && current ? `<p class="save-meta">Shared results · ${full ? `First ${esc(manifest.sharedDepth ?? manifest.groups[0].length)} rounds from GitHub` : 'All duels from GitHub'}</p>` : ''}
      <p data-reused class="save-meta">${num(progress.reused ?? 0)} pairings reused</p>
      <div class="save-tools">${actions}</div>
      ${done && current && !worker ? (done <= recorded ? '<div class="save-tools"><button class="secondary" data-local-ranks>Rank builds</button><button class="secondary" data-export-results>Export results</button></div>' : `<p>This run saved the first ${num(recorded)} pairing scores. You can still view local standings.</p>`) : ''}
      </div>
      <p class="save-meta">${!current ? 'Discard these results and prepare a new run to use the current balance.' : complete ? 'Complete for this pool. These are simulated duels, not team win rates.' : full ? warning : 'Progress saves after each batch. Closing or hiding this window pauses the run.'}</p>
      ${done && !complete && current ? `<p>${worker ? 'Pause to see results.' : engine.through?.(progress.state.depth) === done ? 'Partial results · Every build tested has faced the full field so far.' : 'Partial results · Builds may have faced different opponents.'}</p>` : ''}`
      table.replaceChildren()
      if (current && !worker && done) {
        results(db, table, engine, progress, preview, trial)
        if (full && progress.state.improvements.length)
          body.append(
            roundHistory(
              progress.state.improvements,
              engine.entrant,
              manifest.groups.length,
              Math.max(sharedRounds, manifest.groups[0].length),
            ),
          )
      }
    }
    showProgress()
    const bind = (selector, fn) => body.querySelector(selector)?.addEventListener('click', fn)
    bind('[data-start],[data-resume]', () => launch(false))
    bind('[data-next-round]', () => launch(false, true))
    bind('[data-pause]', pause)
    bind('[data-discard]', discard)
    bind('[data-local-ranks]', () => openResults('local'))
    bind('[data-export-results]', () => openResults('local', true))
  }

  async function pause() {
    if (!worker && !loading) return
    stop()
    if (pending) await pending.catch(() => {})
    if (alive()) progress ? summary() : choose()
  }

  async function commit(data) {
    const value = await tournamentStore({
      expected: progress?.revision ?? null,
      manifest: data.ready,
      progress: { state: data.state, reused: baseReused + (data.reused ?? 0) },
      pairs: data.pairs,
    })
    if (data.ready) {
      manifest = data.ready
      engine = createRun(db, manifest)
    }
    if (value.state.discoveries && progress) {
      for (const field of ['rows', 'discoveries']) {
        const history = progress.state[field]
        history.push(...value.state[field])
        value.state[field] = history
      }
    }
    progress = value
  }

  // A shared checkpoint needs no simulation worker or local planning.
  async function preparePool(afterDepth = 0) {
    if (!afterDepth && seconds !== sharedSeconds) return launch(true)
    const controller = new AbortController()
    loading = controller
    request?.abort()
    portable.hidden = true
    error.textContent = ''
    note.textContent = ''
    body.innerHTML =
      '<div class="save-current"><strong data-trial-status>Checking shared results…</strong><button class="secondary" data-cancel-prepare>Cancel</button></div>'
    body.querySelector('button').onclick = pause
    let previous
    let saved = await openRounds(
      db,
      balance,
      mode,
      sharedSeconds,
      controller.signal,
      undefined,
      (key) => {
        previous = key
      },
      afterDepth,
    ).catch(() => undefined)
    if (controller.signal.aborted || !alive()) return
    if (afterDepth && !saved) {
      loading = null
      return summary()
    }
    if (previous) {
      loading = null
      request = controller
      offerHistory(showResults(), previous, mode, controller.signal)
      body.innerHTML = '<button class="primary" data-prepare-current>Prepare current builds</button>'
      body.querySelector('button').onclick = () => {
        leaveRanking()
        launch(true)
      }
      return
    }
    if (!saved) {
      loading = null
      return launch(true)
    }
    let write
    try {
      if (afterDepth) {
        saved = await sharedUpdate(manifest, progress, saved)
        if (controller.signal.aborted || !alive()) return
        if (!saved) return summary()
        body.querySelector('button').disabled = true
      }
      baseReused = 0
      pending = write = commit(saved)
      await write
      if (!controller.signal.aborted && alive()) {
        if (afterDepth)
          note.textContent = `Updated from round ${afterDepth} to ${saved.state.depth} with shared results. Your earlier scores are unchanged.`
        summary()
      }
    } catch (reason) {
      if (!controller.signal.aborted) fail(reason)
    } finally {
      if (loading === controller) loading = null
      if (pending === write) pending = null
    }
  }

  function launch(prepare, oneRound = false, settings) {
    error.textContent = ''
    try {
      const job = new Worker(new URL('./tournament-worker.js', import.meta.url), { type: 'module' })
      worker = job
      baseReused = progress?.reused ?? 0
      request?.abort()
      portable.hidden = true
      if (prepare) {
        body.innerHTML = `<div class="save-current"><strong data-trial-status>Preparing builds…</strong>
          <progress aria-label="Heroes prepared" value="0" max="${db.heroes.size}"></progress>
          <button class="secondary" data-cancel-prepare>Cancel preparation</button></div>`
        body.querySelector('button').onclick = pause
      } else summary()
      job.onerror = () => {
        if (job === worker) fail(new Error('Could not run the tournament. Reopen to retry.'))
      }
      job.onmessage = async ({ data }) => {
        if (job !== worker) return
        if (!alive()) return stop()
        if (data.error) return fail(new Error(data.error))
        if (data.preparing) {
          body.querySelector('progress').value = data.preparing
          return
        }
        try {
          pending = commit(data)
          await pending
          if (job !== worker || !alive()) return
          if (data.ready && !data.ready.shared && !settings && seconds === sharedSeconds)
            note.textContent = 'Shared results unavailable. Your local tournament is ready to start.'
          if (data.ready || data.paused || progress.state.done === manifest.total) {
            stop()
            summary()
          } else {
            // Keep the Pause button mounted while a finger is on it.
            showProgress()
            if (manifest.mode !== 'evolution')
              body.querySelector('[data-reused]').textContent = `${num(progress.reused)} pairings reused`
            job.postMessage({ next: true, done: progress.state.done })
          }
        } catch (reason) {
          if (job === worker) fail(reason)
        } finally {
          pending = null
        }
      }
      const data = prepare
        ? { prepare, db, mode: settings ? 'evolution' : mode, settings, seconds, balance }
        : {
            manifest,
            db,
            state: progress.state,
            balance,
            oneRound,
            imported,
            recordUntil: pairLimit(progress),
          }
      helpers = startHelpers(job, db, balance)
      try {
        job.postMessage({ ...data, ports: helpers.ports }, helpers.ports)
      } catch {
        helpers.close()
        job.postMessage(data)
      }
    } catch (reason) {
      fail(reason)
    }
  }

  async function restore() {
    const saved = await tournamentStore()
    balance = await balanceKey(db)
    if (!alive()) return
    if (!saved) return choose()
    ;({ manifest, progress } = saved)
    if (manifest.balance === balance) {
      engine = createRun(db, manifest)
      engine.validate(progress.state)
      const depth = updateDepth(manifest, progress, engine)
      if (depth && !document.hidden) return preparePool(depth)
    }
    summary()
  }
  restore().catch((reason) => {
    error.textContent = reason.message
    body.innerHTML =
      '<p>Cannot restore this tournament.</p><div class="save-tools">' +
      (progress ? discardButton : '') +
      '</div>'
    body.querySelector('[data-discard]')?.addEventListener('click', discard)
  })
}
