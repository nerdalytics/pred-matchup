import { icon } from './icons.js'
import { readLevel } from './levels.js'
import { scan } from './scan.js'
import { highlighted, reviewChanges, scanLanes, scanOptions, selection } from './scan-input.js'
import { purchaseTier, scanPlan } from './scan-match.js'
import { esc, selected } from './ui.js'

export const files = `<div class="scan-files">
  <label class="primary">${icon('camera')}Take photo<input type="file" accept="image/*" capture="environment" aria-label="Take photo"></label>
  <label class="secondary">${icon('grid')}Choose image<input type="file" accept="image/*" aria-label="Choose image"></label>
</div>`

export async function photoCanvas(file) {
  const url = URL.createObjectURL(file)
  const img = new Image()
  try {
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    const ratio = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight))
    canvas.width = Math.round(img.naturalWidth * ratio)
    canvas.height = Math.round(img.naturalHeight * ratio)
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Show only local crops. No player name, image, or camera metadata goes into
// match state, analytics, a network request or the share link.
export function crop(canvas, source, box) {
  canvas.width = canvas.height = 72
  canvas.getContext('2d').drawImage(source, box.x - box.w / 2, box.y - box.h / 2, box.w, box.h, 0, 0, 72, 72)
}

function reviewField(field, i) {
  const style = !field.id ? 'sale' : field.box && !field.box.accepted ? 'uncertain' : ''
  const position = field.slot ? `Item ${field.slot}` : field.key === 'crest' ? 'Crest' : ''
  return `<button data-field="${i}" ${selected(field.selected)} class="${style}">
    ${field.box ? '<canvas aria-hidden="true"></canvas>' : ''}<span>${position ? `<small>${position}</small>` : ''}${esc(field.label)}</span></button>`
}

// Keep the raw slot positions available even when the Tier 3 filter or an
// unchanged build leaves nothing to review. Only copy the seven icon crops.
function showSlots(root, db, canvas, hits) {
  const details = root.querySelector('.scan-slots')
  const grid = details.querySelector('div')
  for (const hit of hits) {
    const hero = db.heroes.get(hit.hero.id)
    if (!hero) continue
    const name = document.createElement('strong')
    name.className = hit.side ? 'enemy' : 'allies'
    name.textContent = hero.name
    grid.append(name)
    for (const [i, slot] of hit.slots.entries()) {
      const item = db.items.get(slot.id)
      const tier = purchaseTier(db, slot.id)
      const known = slot.accepted && (i ? tier : item?.tier === 'crest')
      const status = known ? (i ? `T${tier}` : 'Crest') : slot.empty && slot.emptyFrame ? '–' : '?'
      const cell = document.createElement('span')
      const icon = document.createElement('canvas')
      crop(icon, canvas, slot)
      const label = known ? item.name : status === '–' ? 'Empty' : 'Unsure'
      cell.setAttribute('role', 'img')
      cell.setAttribute('aria-label', `${i ? `Item ${i}` : 'Crest'} · ${label}`)
      cell.append(icon, status)
      grid.append(cell)
    }
  }
}

const slots = `<details class="scan-slots"><summary>Check item slots</summary>
  <p>Only Tier 3 items are imported. A question mark means the scan was uncertain. A dash marks an empty slot.</p>
  <div><b>Crest</b><b>1</b><b>2</b><b>3</b><b>4</b><b>5</b><b>6</b></div></details>`

function reviewRow(db, row, index, canChoose) {
  const label = esc(db.heroes.get(row.hero).name)
  return `<section class="scan-row ${row.side ? 'enemy' : 'allies'}" data-scan-row="${index}">
    <div class="scan-player">
      <button data-include ${selected(row.enabled)}><canvas aria-hidden="true"></canvas>${label}</button>
      ${row.side ? '' : `<button data-self aria-label="Playing as ${label}" ${canChoose ? '' : 'disabled'}></button>`}
    </div>
    <div class="scan-fields">${row.fields.map(reviewField).join('')}</div>
  </section>`
}

function review(root, db, match, canvas, hits, apply) {
  const lanes = scanLanes(hits)
  const observations = hits
    .map((row, i) => scanOptions(db, row, lanes[i], readLevel(canvas, row.level)?.level))
    .filter((row) => db.heroes.has(row.hero))
  if (!observations.length) return false
  const { rows, held, ambiguous } = reviewChanges(db, match, observations)
  const read = `${observations.length} of 10 rows read`
  const notices = [
    held ? 'Kept items where a sale was unclear.' : '',
    ambiguous ? 'Skipped duplicate portraits.' : '',
    observations.length < 10 ? 'Unreadable rows stay unchanged.' : '',
  ]
    .filter(Boolean)
    .join(' ')
  if (!rows.length) {
    root.innerHTML = `<section class="scan-intro"><small>${read}</small>
      <h3>No changes</h3><p>${notices || 'Your scoreboard is up to date.'}</p>${slots}
      <div class="scan-files"><button class="link" data-retry>Retake</button>
      <button class="primary" data-do="close">Done</button></div></section>`
    showSlots(root, db, canvas, hits)
    return true
  }
  const mine = match.players[0].hero
  const hasSuggestions = rows.some((row) => row.fields.some((field) => !field.selected))
  const highlightedRows = hits.filter((r) => r.hero.accepted && highlighted(canvas, r))
  let selfId = mine || (highlightedRows.length === 1 ? highlightedRows[0].hero.id : '')
  const teams = rows
    .map(
      (row, i) =>
        `${row.side !== rows[i - 1]?.side ? `<h3>${row.side ? 'Enemy team' : 'Your team'}</h3>` : ''}${reviewRow(db, row, i, !mine)}`,
    )
    .join('')
  root.innerHTML = `<div class="scan-scroll">
    <p><strong>${read} · ${match.players.some((p) => p.hero) ? 'Changes only' : 'Tier 3 only'}</strong><br>Tap a hero or value to skip it.${hasSuggestions ? ' Tap a yellow suggestion to include it.' : ''}</p>
    ${slots}${teams}
  </div>
  <div class="scan-apply"><button data-uncertain hidden></button><div role="status"></div>
    <div><button class="link" data-retry>Retake</button><button class="primary" data-apply></button></div>
  </div>`
  showSlots(root, db, canvas, hits)
  const sections = root.querySelectorAll('[data-scan-row]')
  const submit = root.querySelector('[data-apply]')
  const uncertain = root.querySelector('[data-uncertain]')
  const note = root.querySelector('[role=status]')
  sections.forEach((section, i) => {
    const row = rows[i]
    crop(section.querySelector('[data-include] canvas'), canvas, row.box)
    for (const node of section.querySelectorAll('button[data-field] canvas')) {
      crop(node, canvas, row.fields[+node.parentElement.dataset.field].box)
    }
  })
  let plan
  function redraw() {
    sections.forEach((section, i) => {
      const row = rows[i]
      section.querySelector('[data-include]').setAttribute('aria-pressed', row.enabled)
      const you = section.querySelector('[data-self]')
      if (you) {
        you.textContent = row.hero === selfId ? '✓ You' : 'Set as me'
        you.setAttribute('aria-pressed', row.hero === selfId)
        you.hidden = !!mine && row.hero !== mine
      }
      for (const field of section.querySelectorAll('[data-field]')) {
        field.disabled = !row.enabled
        field.setAttribute('aria-pressed', row.fields[+field.dataset.field].selected)
      }
    })
    plan = scanPlan(db, match, selection(rows), selfId)
    const count = plan.applied.length
    submit.textContent = count ? `Update ${count} ${count === 1 ? 'hero' : 'heroes'}` : 'No changes selected'
    submit.disabled = !count
    const pending = root.querySelectorAll('.uncertain[aria-pressed=false]:enabled').length
    uncertain.hidden = !pending
    uncertain.textContent = `Review ${pending} unchecked ${pending === 1 ? 'suggestion' : 'suggestions'} ↑`
    note.textContent = !selfId && rows.some((r) => !r.side) ? 'Tap “Set as me” beside your hero. ' : ''
    note.textContent += plan.skipped.length ? plan.skipped.join(' · ') : notices
  }
  root.onclick = (event) => {
    const button = event.target.closest('button')
    if (!button || button.disabled) return
    if (button === submit) return apply(plan.next, plan.applied.length)
    if (button === uncertain) {
      const first = root.querySelector('.uncertain[aria-pressed=false]:enabled')
      first?.scrollIntoView({ block: 'center' })
      first?.focus({ preventScroll: true })
      return
    }
    const section = button.closest('[data-scan-row]')
    if (!section) return
    const row = rows[+section.dataset.scanRow]
    if (button.hasAttribute('data-include')) row.enabled = !row.enabled
    if (button.hasAttribute('data-self')) {
      selfId = selfId === row.hero ? '' : row.hero
      row.enabled = true
    }
    const field = row.fields[button.dataset.field]
    if (field) field.selected = !field.selected
    redraw()
  }
  redraw()
  return true
}

export function scanDialog(dialog, open, db, match, apply) {
  open(
    `<div class="row dialog-head"><h2 id="dialog-title">Scan scoreboard</h2>
      <button class="quiet" data-do="close" aria-label="Close">${icon('close')}</button></div>
      <div class="photo-scan"></div>`,
    true,
  )
  const root = dialog.querySelector('.photo-scan')
  const controller = new AbortController()
  let generation = 0
  dialog.addEventListener(
    'close',
    () => {
      generation++
      controller.abort()
      root.onclick = null
      root.replaceChildren()
    },
    { once: true },
  )
  const choose = (message = '') => {
    root.onclick = null
    root.innerHTML = `<section class="scan-intro">
      <small>Experimental · On this device</small>
      <h3>Fit both teams in the frame</h3>
      <p>Hold your phone sideways and face the screen straight on. Close any tooltips first.</p>
      ${message ? `<p role="alert">${message}</p>` : ''}
      ${files}
      <button class="link" data-do="scanBuild">${icon('shop',16)}Scan a build instead</button>
      <p>${match.players.some((p) => p.hero) ? 'Only changes will appear for review. Keep all six item slots visible to detect sales.' : 'Review heroes, levels, crests, Eternals and Tier 3 items before applying. Roles follow the five scoreboard rows.'} Your photo stays in this browser.</p>
    </section>`
  }
  root.addEventListener('click', (event) => {
    if (event.target.closest('[data-retry]')) choose()
  })
  root.addEventListener('change', async (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    const current = ++generation
    root.innerHTML = '<p class="scan-intro" role="status">Reading scoreboard…</p>'
    let canvas
    try {
      const response = await fetch('./data/scan-catalog.json', { signal: controller.signal })
      if (!response.ok) throw new Error('Catalog unavailable')
      const catalog = await response.json()
      canvas = await photoCanvas(file)
      if (!dialog.open || current !== generation) return
      const hits = scan(canvas, catalog)
      if (!review(root, db, match, canvas, hits, apply))
        choose('No readable rows. Move closer and keep the item slots visible.')
    } catch {
      if (dialog.open && current === generation)
        choose(
          'Could not read the image or load the icon catalog. Try a JPEG or PNG and check your connection.',
        )
    } finally {
      if (canvas) canvas.width = canvas.height = 0
    }
  })
  choose()
}
