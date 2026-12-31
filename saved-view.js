import { purchasePanel } from './purchase-view.js'
import { icon } from './icons.js'
import { goalLabels } from './item-goals.js'
import { buildIcon, buildPicks } from './build-icons.js'
import { who } from './profile.js'
import { buildSeat, buildSource, useBuild } from './saved-builds.js'
import { deleteSave, listSaves, writeSave } from './saved-store.js'
import { art, esc, selected, stackDescription } from './ui.js'

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const profile = (goal) => goalLabels[goal] ?? 'Hero fit'
const heroName = (db, p) => db.heroes.get(p.hero)?.name
const buildTitle = (db, p) => [heroName(db, p), p.role].filter(Boolean).join(' · ')
const teamNames = (db, m) => m.players.map((p) => heroName(db, p)).filter(Boolean)
const defaultName = (db, { kind, data }) =>
  kind === 'build'
    ? buildTitle(db, data)
    : [data.mode, teamNames(db, data)[0], data.fight.minute ? `${data.fight.minute} min` : '']
        .filter(Boolean)
        .join(' · ')

function saveForm(name, label, notes) {
  return `<form class="save-form"><input name="name" aria-label="Save name" required maxlength="60" autocomplete="off" value="${esc(name)}">
    <button class="primary" type="submit">${label}</button>
    ${
      notes === undefined
        ? ''
        : `<details class="build-notes"${notes ? ' open' : ''}><summary>Build notes</summary>
      <textarea name="notes" aria-label="Build notes" maxlength="600" rows="3" placeholder="When to use it, swaps or purchase order">${esc(notes)}</textarea>
    </details>`
    }</form>`
}

function report(root, message, error = false) {
  const box = root.querySelector('[role=status]')
  box.textContent = message
  box.classList.toggle('loss', error)
}

function protect(root, run) {
  try {
    run()
  } catch (error) {
    report(
      root,
      error.name === 'SecurityError'
        ? 'Browser storage is unavailable. Allow site data and try again.'
        : error.message,
      true,
    )
  }
}

// Save the comparison on screen without equipping it or discarding the search.
export function bindPreviewSave(root, db, source) {
  const box = root.querySelector('.save-preview')
  box.innerHTML = `<summary>${icon('bookmark', 16)}Save build</summary>
    ${saveForm(defaultName(db, source), 'Save copy', source.notes ?? '')}<p role="status"></p>`
  box.querySelector('form').onsubmit = (event) => {
    event.preventDefault()
    protect(box, () => {
      const record = writeSave(db, localStorage, {
        ...source,
        name: event.target.elements.name.value,
        notes: event.target.elements.notes.value,
      })
      report(box, `Saved “${record.name}” in Builds.`)
    })
  }
}

function tile(entry, type, details, proposed = false) {
  if (!entry) return '<span class="save-empty"></span>'
  // The compact saved-list preview is already inside a button.
  if (details) return buildIcon(entry, type, { proposed })
  const name = (proposed ? 'Proposed ' : '') + entry.name
  const description = entry.tier ? stackDescription(entry.id) : ''
  return `<span class="save-tile" role="img" aria-label="${esc(name)}" title="${esc(name)}"${proposed ? ' data-planned' : ''}${description}>${art(entry, type)}</span>`
}

function preview(db, record, details = false) {
  const { kind, data: p, goal } = record
  if (kind === 'match') {
    const slots = p.players.map((row) => tile(db.heroes.get(row.hero), 'hero', details))
    const count = p.players.reduce((n, row) => n + row.items.filter(Boolean).length, 0)
    const bans = p.bans.map((id) => db.heroes.get(id)?.name).filter(Boolean)
    return `<span class="save-meta">${p.mode} · ${teamNames(db, p).length}/10 heroes · ${count} items${p.fight.minute ? ` · ${p.fight.minute} min` : ''}</span>
      <span class="saved-teams"><span>${slots.slice(0, 5).join('')}</span><b>vs</b><span>${slots.slice(5).join('')}</span></span>
      ${details && bans.length ? `<span class="save-meta">Bans · ${esc(bans.join(', '))}</span>` : ''}`
  }
  const hero = db.heroes.get(p.hero)
  const items = p.items.map((id) => db.items.get(id))
  const names = items.filter(Boolean).map((row) => row.name)
  return `<span class="saved-hero">${details ? buildIcon(hero, 'hero') : art(hero, 'hero')}<span>
    <strong>${esc(buildTitle(db, p))}</strong><span class="save-meta">Level ${p.level}${goal ? ` · ${profile(goal)}` : ''}</span>
    </span></span>
    <span class="saved-gear">${items.map((item, i) => tile(item, 'item', details, p.planned?.[i])).join('')}</span>
    ${
      details
        ? `<span class="save-meta">${esc(names.join(' · ') || 'No items')}</span>
      <span class="saved-picks">${Object.entries(buildPicks(db, p))
        .filter(([, entry]) => entry)
        .map(
          ([key, entry]) =>
            `<span>${buildIcon(entry, key, { player: p, proposed: p.planned?.[key] })}${esc(entry.name)}</span>`,
        )
        .join('')}</span>
      ${p.planned ? '<span class="save-meta">Dashed icons are suggestions.</span>' : ''}`
        : ''
    }`
}

function teamGear(db, match) {
  const rows = match.players
    .map((p, seat) => {
      if (!p.hero && !p.crest && !p.items.some(Boolean)) return ''
      const label = heroName(db, p) || who(seat)
      const gear = [p.crest, ...p.items].map((id, i) =>
        tile(db.items.get(id), i ? 'item' : 'crest', true, p.planned?.[i ? i - 1 : 'crest']),
      )
      return `<div><span class="save-meta">${esc(who(seat))} · ${esc(label)} · Level ${p.level}</span>
      <span class="saved-gear">${gear.join('')}</span></div>`
    })
    .join('')
  return rows ? `<details class="saved-roster"><summary>Team gear</summary>${rows}</details>` : ''
}

function matches(db, record, query) {
  const { name, kind, data, goal } = record
  const players = kind === 'match' ? data.players : [data]
  const terms = [
    name,
    data.mode,
    record.notes,
    kind === 'match' ? data.role : profile(goal),
    ...players.flatMap((p) => [
      heroName(db, p),
      p.role,
      ...[p.crest, ...p.items].map((id) => db.items.get(id)?.name),
    ]),
  ]
  return terms.join(' ').toLowerCase().includes(query.trim().toLowerCase())
}

export function showSaves(db, match, dialog, open, head, load, scan, rate, updates, viewRounds) {
  const finished = (record) => record?.data.items.every((id) => db.items.get(id)?.tier === 'complete')
  const seat = buildSeat(match)
  const build = buildSource(db, match)
  const sources = { build, match: { kind: 'match', data: match } }
  let kind = build ? 'build' : 'match'
  let query = ''
  let active
  let root
  const show = (title, html) => {
    open(`${head(title)}<div class="saves">${html}</div>`)
    root = dialog.querySelector('.saves')
  }

  async function openTournament(button) {
    const current = root
    if (button) button.disabled = true
    try {
      const { showTournament } = await import('./tournament-view.js')
      if (!dialog.open || !current.isConnected) return
      showTournament(
        db,
        match.fight.seconds,
        dialog,
        open,
        head,
        () => list(),
        (p) => preview(db, { kind: 'build', data: p }, true) + purchasePanel(db, p.items),
        (player) => load(useBuild(match, { data: player }, true), 'Test build loaded'),
        updates,
        !button,
      )
    } catch {
      if (button) button.disabled = false
      report(current, 'Could not load the tournament. Check your connection.', true)
    }
  }

  function list(message = '') {
    const source = sources[kind]

    const context =
      kind === 'match'
        ? 'Both teams · Bans · Gear · Fight settings'
        : build
          ? `${who(seat)} · ${buildTitle(db, build.data)}`
          : 'Choose a hero to save a build.'
    show(
      'Saved builds & matches',
      `
      <div class="save-tabs">${['build', 'match']
        .map(
          (key) => `<button data-kind="${key}" ${selected(kind === key)}>
        ${icon(key === 'build' ? 'shop' : 'Draft', 17)}${key === 'build' ? 'Builds' : 'Matches'}</button>`,
        )
        .join('')}</div>
      <div class="save-tools"><button class="secondary" data-tournament>${icon('In game', 17)}Build tournament</button>
      <button class="secondary" data-scan-build>${icon('camera', 18)}Scan build</button>
      ${kind === 'build' && finished(build) ? `<button class="secondary" data-rate-current>${icon('In game', 17)}Rate current build</button>` : ''}</div>
      <div class="save-current"><p>${esc(context)}</p>
      ${source ? saveForm(defaultName(db, source), `Save ${kind}`, kind === 'build' ? '' : undefined) : ''}</div>
      <p role="status"></p>
      <p class="save-meta">Saved in this browser only. Reset keeps your saves.</p>
      <div class="saved-list"></div>`,
    )
    report(root, message)
    const tournament = root.querySelector('[data-tournament]')
    tournament.onclick = () => openTournament(tournament)
    root.querySelector('[data-scan-build]').onclick = scan
    const rating = root.querySelector('[data-rate-current]')
    if (rating)
      rating.onclick = () => rate({ ...build, seat: seat === 'trial' ? undefined : seat }, () => list())
    for (const tab of root.querySelectorAll('[data-kind]'))
      tab.onclick = () => {
        query = ''
        kind = tab.dataset.kind
        list()
        root.querySelector('[aria-pressed=true]').focus({ preventScroll: true })
      }
    const form = root.querySelector('form')
    if (form)
      form.onsubmit = (event) => {
        event.preventDefault()
        protect(root, () => {
          const record = writeSave(db, localStorage, {
            ...source,
            name: form.elements.name.value,
            notes: form.elements.notes?.value,
          })
          query = ''
          list(`Saved “${record.name}”.`)
        })
      }
    protect(root, () => {
      const { records, invalid } = listSaves(db, localStorage)
      const rows = records.filter((r) => r.kind === kind)
      const pane = root.querySelector('.saved-list')
      pane.innerHTML = `${invalid ? '<p class="loss">Some saves could not be read.</p>' : ''}
        ${rows.length ? `<label class="search">${icon('search', 17)}<input type="search" aria-label="Search saves" placeholder="Name, hero, role, item or notes"></label>` : ''}
        <div class="save-results"></div>`
      const search = pane.querySelector('input')
      if (search) search.value = query
      const results = pane.querySelector('.save-results')
      const filter = () => {
        const found = query ? rows.filter((r) => matches(db, r, query)) : rows
        results.innerHTML =
          found
            .map(
              (r) => `<button class="save-card" data-saved="${r.id}">
          <span class="save-title">${esc(r.name)}${icon('arrow', 18)}</span>
          ${preview(db, r)}<span class="save-date">${esc(date.format(r.updated))}</span></button>`,
            )
            .join('') ||
          `<p class="save-none">${rows.length ? 'No matching saves.' : kind === 'build' ? 'No saved builds yet.' : 'No saved matches yet.'}</p>`
      }
      filter()
      pane.oninput = (event) => {
        query = event.target.value
        filter()
      }
      results.onclick = (event) => {
        const button = event.target.closest('[data-saved]')
        if (!button) return
        active = rows.find((r) => r.id === button.dataset.saved)
        detail()
      }
    })
  }

  function detail() {
    const game = kind === 'match'
    const real = !game && seat !== 'trial'
    const next = game ? active.data : real && useBuild(match, active)
    const note = game
      ? 'Loading replaces the current match, including both teams and fight settings.'
      : next
        ? `${seat === 0 ? 'Your hero' : who(seat)} keeps the current lane. Loading replaces gear, level, choices and progress.`
        : real
          ? 'Select this hero or an available empty slot to use the build in your match.'
          : 'Opens as a test build, separate from both teams.'
    const replace = game || build?.data.hero === active.data.hero
    show(
      game ? 'Saved match' : 'Saved build',
      `
      <button class="link" data-back-saves>‹ All ${game ? 'matches' : 'builds'}</button>
      <div class="save-preview-card"><h3>${esc(active.name)}</h3>${preview(db, active, true)}${game ? teamGear(db, active.data) : ''}</div>
      ${active.notes ? `<p class="saved-notes">${esc(active.notes)}</p>` : ''}
      ${!game && finished(active) ? `<button class="secondary rate-saved" data-rate-saved>${icon('In game', 18)}Rate build</button>` : ''}
      ${!game && !finished(active) ? '<p class="save-meta">Finish all six items to rate this build.</p>' : ''}
      <p class="save-note">${esc(note)}</p>
      ${next ? `<button class="primary" data-load>${game ? 'Load match' : 'Use build'}</button>` : ''}
      ${game ? '' : `<button class="${next ? 'secondary' : 'primary'}" data-try>Try in Heroes</button>`}
      <div class="save-manage"><button data-edit="rename">${game ? 'Rename' : 'Rename / notes'}</button>
      ${replace ? '<button data-edit="replace">Replace</button>' : ''}<button data-edit="delete">Delete</button></div>
      <div class="save-edit"></div><p role="status"></p>`,
    )
    root.querySelector('[data-back-saves]').onclick = () => list()
    const rating = root.querySelector('[data-rate-saved]')
    if (rating) rating.onclick = () => rate(active, detail)
    if (next)
      root.querySelector('[data-load]').onclick = () => load(next, game ? 'Match loaded' : 'Build loaded')
    if (!game)
      root.querySelector('[data-try]').onclick = () =>
        load(useBuild(match, active, true), 'Test build loaded')
    for (const edit of root.querySelectorAll('[data-edit]')) edit.onclick = () => manage(edit.dataset.edit)
    root.querySelector('button').focus({ preventScroll: true })
  }

  function manage(action) {
    const game = kind === 'match'
    const box = root.querySelector('.save-edit')
    const remove = action === 'delete'
    const replace = action === 'replace'
    const label = remove ? 'Delete' : replace ? 'Replace' : 'Rename'
    const source = sources[kind]
    const from = kind === 'match' ? 'the current match' : 'the current hero build'
    const question = remove
      ? `Delete “${active.name}” from this browser?`
      : `Replace “${active.name}” with ${from}?`
    box.innerHTML =
      remove || replace
        ? `<p>${esc(question)}</p><form class="actions">
      <button type="button" class="secondary">Cancel</button><button type="submit" class="primary">${label} ${kind}</button></form>`
        : saveForm(active.name, game ? 'Save name' : 'Save changes', game ? undefined : (active.notes ?? ''))
    const form = box.querySelector('form')
    const cancel = form.querySelector('button[type=button]')
    if (cancel)
      cancel.onclick = () => {
        box.replaceChildren()
        root.querySelector(`[data-edit="${action}"]`).focus()
      }
    form.onsubmit = (event) => {
      event.preventDefault()
      protect(root, () => {
        if (remove) deleteSave(localStorage, active)
        else
          writeSave(
            db,
            localStorage,
            replace
              ? { ...source, name: active.name, notes: active.notes }
              : { ...active, name: form.elements.name.value, notes: form.elements.notes?.value },
            active,
          )
        query = ''
        list(remove ? 'Deleted.' : 'Saved changes.')
      })
    }
    box.scrollIntoView({ block: 'nearest' })
    if (cancel) cancel.focus()
    else form.elements.name.select()
  }
  if (viewRounds) {
    show('Build tournament', '<p role="status">Loading shared results…</p>')
    openTournament()
  } else list()
}
