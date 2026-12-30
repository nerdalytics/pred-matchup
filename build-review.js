import { choiceButton, setValue } from './choices.js'
import { questionsFor } from './coverage-questions.js'
import { coverageFor, coverageLabels } from './coverage-view.js'
import { goalLabels } from './item-goals.js'
import { who } from './profile.js'
import { choices } from './loadout.js'
import { bindPreviewSave } from './saved-view.js'
import { art, esc, stackDescription } from './ui.js'

const perc = (value) => `${Number(value.toFixed(1))}%`
const mean = (value) => Math.round(value).toLocaleString('en')
const cost = (db, p) =>
  p.items.reduce((total, id) => {
    const item = db.items.get(id)
    return total + (db.items.get(item?.evolvesFrom)?.cost ?? item?.cost ?? 0)
  }, 0)

function inventory(db, p) {
  return `<span class="rated-items">${p.items
    .map((id) => {
      const item = db.items.get(id)
      return item
        ? `<span aria-label="${esc(item.name)}" role="img" title="${esc(item.name)}"${stackDescription(item.id)}>${art(item, 'item')}</span>`
        : '<span></span>'
    })
    .join('')}</span>`
}

function effects(db, player) {
  return player.items
    .map((id) => {
      const item = db.items.get(id)
      if (!item) return ''
      const review = coverageFor('item', item)
      const links = questionsFor('item', id)
        .map(
          ({ number, title }) =>
            ` <a href="./#coverage/${number}" target="_blank" rel="noopener" aria-label="Question #${number} · ${esc(title)}">#${number}</a>`,
        )
        .join('')
      return `<div class="rated-effect">${art(item, 'item')}<div><b>${esc(item.name)}</b>
      <p>${esc(item.hint)}</p><p class="tip">Fight model · ${coverageLabels[review.status]} · ${esc(review.note)}${links}</p>
    </div></div>`
    })
    .join('')
}

function loadout(db, p) {
  const { minors, augment } = choices(db, p)
  const entries = [
    [db.items.get(p.crest), 'crest'],
    [db.eternals.get(p.eternal), 'eternal'],
    ...minors.map((e) => [e, 'minor']),
    [augment, 'augment'],
  ]
  return `<div class="rated-picks">${entries
    .filter(([e]) => e)
    .map(([e, k]) => `<span>${art(e, k)}${esc(e.name)}</span>`)
    .join('')}</div>`
}

function progression(report) {
  return `<ul>${report.rows.map((r) => `<li><b>${esc(r.name)}</b> · ${esc(r.values[1])} (${esc(r.source)})</li>`).join('')}</ul>`
}

function settingNotes(fight, subject = 0) {
  if (!fight) return ''
  const terrain = esc(fight.terrain.replaceAll('-', ' '))
  const settings = fight.sides.map((s) => esc(`${s.aim}% aim, ${s.blink} blink${s.jumps ? ', jumping' : ''}${s.kite === false ? ', kiting off' : ', kiting on'}`))
  return `<p>Both builds play as ${esc(who(subject))}. Terrain · ${terrain}. Your side · ${settings[0]}. Enemy · ${settings[1]}.</p>
    <p>${fight.objectives ? 'Match objectives apply to both comparisons. Check the In game tab for active buffs.' : 'No objective buffs selected.'}</p>`
}

// A count of paired trials is meaningful even when both kits have a perfect
// record. Never treat a single simulated duel as a universal build score.
export function ratingReport(db, result) {
  const { saved, quick, trials, enemy, enemyId, role, filled, enemyFilled, minute, seconds, goal } = result
  const foe = db.heroes.get(enemyId).name
  const rival = esc(foe)
  const quality = saved.wins - quick.wins
  const title =
    quality === 0
      ? 'Same number of wins'
      : `${Math.abs(quality)} ${quality > 0 ? 'more' : 'fewer'} ${Math.abs(quality) === 1 ? 'win' : 'wins'} than the quick build`
  const reasons = [...new Set([...saved.timing, ...saved.synergies, ...saved.counters])]
  const row = (label, fn) =>
    `<tr><th scope="row">${label}</th><td>${fn(saved)}</td><td>${fn(quick)}</td></tr>`
  const pressure = saved.damage - quick.damage
  const hp = saved.health - quick.health
  const comparison = [
    Math.round(pressure) !== 0 ? `${mean(Math.abs(pressure))} ${pressure > 0 ? 'more' : 'less'} damage` : '',
    Math.round(hp) !== 0
      ? `${Math.abs(Math.round(hp))} percentage point${Math.abs(Math.round(hp)) === 1 ? '' : 's'} ${hp > 0 ? 'more' : 'less'} health left`
      : '',
  ].filter(Boolean)
  const details = comparison.length
    ? `Against ${rival}, this build averaged ${comparison.join(' and ')} than the quick build.`
    : 'Both builds averaged similar damage and remaining health.'
  const estimate = (fields) => (fields.length ? esc(fields.join(', ')) : 'None')
  return `<div class="rated-outcome">
    <small>1v1 vs ${rival} · Level 18 · ${minute} min · ${seconds}s</small>
    <h3>${title}</h3>
    <table><thead><tr><th>Per duel</th><th>This build</th><th>Quick build</th></tr></thead><tbody>
      ${row('Wins', (p) => `${p.wins}/${trials}`)}
      ${row('Draws', (p) => p.draws)}
      ${row('Avg. damage', (p) => mean(p.damage))}
      ${row('Avg. healing', (p) => mean(p.healing))}
      ${row('Health left', (p) => perc(p.health))}
      ${row('Enemy HP left', (p) => perc(p.enemyHealth))}
      ${row('Item gold', (p) => mean(cost(db, p)))}
    </tbody></table>
    <p>${details}</p>
    ${filled.length ? '<p class="save-meta">The quick build supplies missing draft choices for both builds. Change them in Heroes to test a different setup.</p>' : ''}
    <p class="save-meta">A win means surviving when the opponent falls, or having a higher percentage of health left when time runs out. These duels leave out teammates and positioning.</p>
  </div>
  ${reasons.length ? `<div class="rating-reasons"><h3>Matchup notes</h3><ul>${reasons.map((reason) => `<li>${esc(reason)}</li>`).join('')}</ul></div>` : ''}
  <details${reasons.length ? '' : ' open'}><summary>What each item does</summary>${effects(db, saved)}</details>
  <details><summary>Quick build · ${esc(goalLabels[goal] ?? 'Hero fit')}</summary>
    ${inventory(db, quick)}
    ${quick.counters
      .concat(quick.synergies)
      .map((text) => `<p>${esc(text)}</p>`)
      .join('')}
    ${effects(db, quick)}</details>
  <details><summary>Opponent and assumptions</summary>
    <p>${rival} · ${result.enemyRecorded ? 'From the match' : 'Sample opponent'} · ${esc(enemy.role)}</p>
    ${inventory(db, enemy)}${loadout(db, enemy)}
    <p>${rival} estimates · ${estimate(enemyFilled)}</p>
    <p>Both ${esc(role)} builds share these choices</p>${loadout(db, saved.player)}
    <p>Estimated choices · ${estimate(filled)}</p>
    ${settingNotes(result.fight, result.subject)}
    <p>Starting health · ${saved.player.hp}% vs ${enemy.hp}%. Both builds face the same opponent with the same starting seeds and both initiative orders. The comparison uses full inventories, regardless of cost.</p>
  </details>
  <details><summary>Purchase order and progression</summary><p>Slow, typical and fast farming are tested. Typical timing is shown below. Recorded counts take priority.</p>
    <h4>This build</h4>${progression(saved.progression)}
    <h4>Quick build</h4>${progression(quick.progression)}
    <h4>${rival}</h4>${progression(result.enemyProgression)}</details>`
}

export function showBuildReview(db, match, record, dialog, open, head, back, tryBuild, backLabel = 'Builds') {
  const p = record.data
  const hero = db.heroes.get(p.hero)
  const right = record.seat >= 5
  const opposition = right ? 'Your team' : 'Enemy team'
  const roster = (right ? match.players.slice(0, 5) : match.players.slice(5)).filter((e) => e.hero)
  const preset = ['steel', 'murdock', 'gadget'].filter(
    (id) => id !== p.hero && !roster.some((e) => e.hero === id),
  )
  const ids = [...roster.map((e) => e.hero), ...preset]
  const rest = [...db.heroes.values()]
    .filter((e) => !ids.includes(e.id))
    .sort((a, b) => a.name.localeCompare(b.name))
  const options = Object.fromEntries(
    [...ids, ...rest.map((e) => e.id)].map((id) => [id, db.heroes.get(id).name]),
  )
  const groups = {}
  if (roster.length) groups[roster[0].hero] = opposition
  if (preset.length) groups[preset[0]] = 'Sample opponents'
  if (rest.length) groups[rest[0].id] = 'All other heroes'
  const first =
    roster.find((e) => e === match.players[right ? match.fight.ally : match.fight.enemy])?.hero ||
    roster.find((row) => row.role && row.role === p.role)?.hero ||
    ids[0]
  open(`${head('Build rating')}<div class="build-rating">
    <button class="link" data-rating-back>‹ ${esc(backLabel)}</button>
    <div class="rating-hero">${art(hero, 'hero')}<div><h3>${esc(record.name || hero.name)}</h3>
      <p>${esc([record.name && hero.name, p.role, `${mean(cost(db, p))} gold`].filter(Boolean).join(' · '))}</p></div></div>
    ${inventory(db, p)}
    ${record.notes ? `<p class="saved-notes">${esc(record.notes)}</p>` : ''}
    <div class="rate-actions">${record.id ? '' : '<details class="save-preview"></details>'}
    <button class="link" data-rating-try>Try in Heroes</button></div>
    <div class="rate-opponent"><strong>Against</strong><span data-foe></span>
    ${choiceButton('Rating opponent', 'data-rate-vs', options, first, groups)}</div>
    <p class="save-meta" data-rating-assumption></p>
    <details class="rate-more"><summary>Compare opponents</summary>
      <p class="save-meta">One duel series per opponent. Missing choices and quick builds adapt to each matchup. Tap a row for details.</p>
      <div data-rating-list></div>
    </details>
    <div data-rating-result aria-live="polite"></div></div>`)
  const root = dialog.querySelector('.build-rating')
  if (!record.id) bindPreviewSave(root, db, record)
  const report = root.querySelector('[data-rating-result]')
  const field = root.querySelector('[data-rate-vs]')
  const more = root.querySelector('.rate-more')
  const rows = root.querySelector('[data-rating-list]')
  const results = new Map()
  // Compare the actual enemy team first. With an empty or partial roster
  // include examples of a frontline hero, a carry and a mage.
  const opponents = new Set(roster.length >= 3 ? roster.map((p) => p.hero) : ids)
  const { data, goal } = record
  let worker, pending
  const stop = () => {
    worker?.terminate()
    worker = null
    pending = null
  }
  dialog.addEventListener('close', stop, { once: true })
  root.querySelector('[data-rating-back]').onclick = () => {
    stop()
    dialog.removeEventListener('close', stop)
    back()
  }
  root.querySelector('[data-rating-try]').onclick = () => {
    stop()
    tryBuild()
  }
  function list() {
    if (!more.open) return
    rows.innerHTML =
      `<div><span>Opponent</span><span>This build</span><span>Quick build</span></div>` +
      [...opponents]
        .map((id) => {
          const foe = db.heroes.get(id)
          const { result, error } = results.get(id) ?? {}
          const wins = (side) => (result ? `${result[side].wins}/${result.trials}` : error ? '—' : '…')
          return `<button data-compare="${esc(id)}" aria-pressed="${field.value === id}">
        <span>${art(foe, 'hero')}${esc(foe.name)}</span><b>${wins('saved')}</b><span>${wins('quick')}</span></button>`
        })
        .join('')
  }
  function show() {
    const { result, error } = results.get(field.value) ?? {}
    if (result) report.innerHTML = ratingReport(db, result)
    else report.textContent = error || 'Comparing both builds…'
  }
  function finish(id, value) {
    pending = null
    results.set(id, value)
    if (id === field.value) show()
    list()
    next()
  }
  // Start with just the requested matchup. Compute the rest one at a
  // time if the user expands the table. The selected opponent takes priority.
  function next() {
    if (!root.isConnected || !dialog.open || pending) return
    const id = !results.has(field.value)
      ? field.value
      : more.open && [...opponents].find((key) => !results.has(key))
    if (!id) return stop()
    pending = id
    const fail = () => {
      stop()
      finish(id, { error: 'Could not simulate this matchup. Choose another opponent or reopen the build.' })
    }
    try {
      const current = worker ?? new Worker(new URL('./rating-worker.js', import.meta.url), { type: 'module' })
      current.onerror = () => {
        if (current === worker) fail()
      }
      current.onmessage = ({ data }) => {
        if (current === worker && root.isConnected) finish(id, data)
      }
      const initial = !worker
      worker = current
      current.postMessage({
        enemyId: id,
        ...(initial && { db, match, build: { data, goal, seat: record.seat } }),
      })
    } catch {
      fail()
    }
  }
  function compare() {
    const enemyId = field.value
    if (pending && pending !== enemyId && !results.has(enemyId)) stop()
    opponents.add(enemyId)
    root.querySelector('[data-foe]').innerHTML = art(db.heroes.get(enemyId), 'hero')
    root.querySelector('[data-rating-assumption]').textContent = roster.some((row) => row.hero === enemyId)
      ? `${opposition} · Open slots are estimated`
      : 'Sample opponent · Suggested gear'
    list()
    show()
    next()
  }
  rows.onclick = (event) => {
    const id = event.target.closest('button')?.dataset.compare
    if (!id) return
    setValue(field, id, options[id])
    more.open = false
    compare()
    field.focus({ preventScroll: true })
    field.scrollIntoView({ block: 'nearest' })
  }
  more.ontoggle = () => {
    if (!more.open && pending !== field.value) stop()
    list()
    next()
  }
  field.onchange = compare
  compare()
}
