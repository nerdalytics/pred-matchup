import { scanBuild } from './build-scan.js'
import { choiceButton, names } from './choices.js'
import { icon } from './icons.js'
import { conflicts, player, roles, searchText } from './match.js'
import { crop, files, photoCanvas } from './scan-view.js'
import { art, esc } from './ui.js'

const rowTip =
  'Frame the six icons under Final Build. Leave out prices, the heading and any rows such as Alternatives or Setup.'

// The frame moves in source pixels. The three sliders cover the same area as
// direct manipulation and keep their values when the phone rotates.
function adjustRow(root, source, rect, read) {
  const { width, height } = source
  const max = Math.min(width, height * 6)
  const center = rect ? rect.x + rect.width / 2 : width / 2
  const middle = rect ? rect.y + rect.height / 2 : height / 2
  const field = (key, label) => `<label>${label}<input type="range" data-row="${key}"></label>`
  root.innerHTML = `<p>${rowTip} Tap the center of the row or use the sliders.</p>
    <div class="photo-frame"><div aria-hidden="true"></div></div>
    <div class="photo-ranges">${field('x', 'Left')}${field('y', 'Top')}${field('width', 'Width')}</div>
    <button class="secondary" data-photo-rescan>Read this row</button>`
  const frame = root.querySelector('.photo-frame')
  const box = frame.firstElementChild
  source.setAttribute('aria-label', 'Build photo')
  frame.prepend(source)
  const [x, y, size] = root.querySelectorAll('input')
  size.max = max
  size.min = Math.min(60, max)
  size.value = rect?.width ?? (width >= height * 5 ? max : max / 3)
  function draw(cx, cy) {
    const w = size.valueAsNumber
    const h = w / 6
    x.max = width - w
    y.max = height - h
    x.value = Math.round(cx - w / 2)
    y.value = Math.round(cy - h / 2)
    Object.assign(box.style, {
      left: `${(x.valueAsNumber / width) * 100}%`,
      top: `${(y.valueAsNumber / height) * 100}%`,
      width: `${(w / width) * 100}%`,
      height: `${(h / height) * 100}%`,
    })
  }
  draw(center, middle)
  frame.onclick = (event) => {
    const bounds = frame.getBoundingClientRect()
    draw(
      ((event.clientX - bounds.left) * width) / bounds.width,
      ((event.clientY - bounds.top) * height) / bounds.height,
    )
  }
  root.oninput = () => {
    const w = size.valueAsNumber
    draw(x.valueAsNumber + w / 2, y.valueAsNumber + w / 12)
  }
  root.querySelector('[data-photo-rescan]').onclick = () =>
    read({
      x: x.valueAsNumber,
      y: y.valueAsNumber,
      width: size.valueAsNumber,
      height: size.valueAsNumber / 6,
    })
}

export function showBuildPhoto(db, initialPlayer, dialog, open, head, onReview) {
  const build = player(db.heroes.has(initialPlayer?.hero) ? initialPlayer.hero : '')
  if (roles.includes(initialPlayer?.role)) build.role = initialPlayer.role
  let source,
    rect,
    slots,
    generation = 0
  const shell = `${head('Import build')}<div class="build-photo"></div>`
  open(shell, true)
  const root = dialog.querySelector('.build-photo')
  function release() {
    generation++
    source = null
    root.replaceChildren()
    dialog.removeEventListener('close', release)
  }
  dialog.addEventListener('close', release)

  function intro(message = '') {
    source = null
    generation++
    root.innerHTML = `<div class="scan-intro">
      <small>On this device</small><h3>Photograph the Builds screen</h3>
      <p>Face the screen straight on. Keep all six Final Build icons visible. Check that the scan skips Alternatives and Setup.</p>
      ${message ? `<p role="alert">${message}</p>` : ''}${files}
      <p>Your photo stays in this browser. Check the items and choose the hero, role and optional crest yourself.</p>
      <button class="link" data-photo-manual>Enter items manually ${icon('arrow', 15)}</button>
    </div>`
  }

  async function read(bounds, file) {
    const current = ++generation
    const active = () => root.isConnected && dialog.open && generation === current
    root.innerHTML = `<div class="scan-intro" role="status">Reading Final Build…</div>`
    if (file) {
      try {
        const image = await photoCanvas(file)
        if (!active()) return
        source = image
      } catch {
        if (active()) intro('Could not open this image. Try a different photo or enter items manually.')
        return
      }
    }
    let result
    try {
      result = await scanBuild(source, bounds)
    } catch {
      // The local scan catalog may be unavailable. Keep manual entry usable.
    }
    if (!active()) return
    const found = result?.slots?.length === 6
    rect = result?.rect ?? bounds
    edit(found ? result.slots : [], !found)
  }

  function edit(matches, missed = false) {
    slots = Array.from({ length: 6 }, (_, i) => {
      const match = matches[i]
      const entry = db.items.get(match?.id)
      build.items[i] = entry?.tier === 'complete' ? entry.id : ''
      return { box: match, confirmed: Boolean(build.items[i] && match.accepted) }
    })
    root.innerHTML = `<div class="photo-editor">
      <div class="photo-scroll">
        <div class="photo-fields">
          <button data-photo-hero></button>
          ${choiceButton('Build role', 'data-photo-role', { '': 'Choose role', ...names(roles) }, build.role)}
          <button data-photo-crest></button>
        </div>
        ${
          source
            ? `<details class="photo-adjust" ${missed ? 'open' : ''}>
          <summary data-photo-adjust>Adjust row</summary>
          ${missed ? '<p role="alert">Couldn’t locate Final Build. Align the frame or fill the slots below.</p>' : ''}
          <div class="photo-crop"></div>
        </details>`
            : ''
        }
        <div class="photo-row-title"><small>Final build</small><span role="status"></span></div>
        <p>${source && matches.length ? 'Compare the photo on the left with the icon on the right. ' : ''}Tap an item to change it.</p>
        <div class="photo-slots"></div>
      </div>
      <div class="photo-footer">
        <button class="link" data-photo-retake>${source ? 'Retake' : 'Use a photo'}</button>
        <button class="primary" data-photo-review>Review build</button>
      </div>
    </div><div class="photo-picker" hidden></div>`
    if (source) adjustRow(root.querySelector('.photo-crop'), source, rect, read)
    draw()
  }

  function draw() {
    const hero = db.heroes.get(build.hero)
    const crest = db.items.get(build.crest)
    root.querySelector('[data-photo-hero]').innerHTML = hero
      ? art(hero, 'hero') + esc(hero.name)
      : 'Choose hero'
    root.querySelector('[data-photo-crest]').innerHTML = crest
      ? art(crest, 'crest') + esc(crest.name)
      : 'Crest (optional)'
    let count = 0
    const rows = slots.map(({ box, confirmed }, i) => {
      const item = db.items.get(build.items[i])
      const conflict = item && conflicts(db, build, item, i)
      const valid = confirmed && !conflict
      if (valid) count++
      const label = item ? esc(item.name) : 'Choose item'
      return `<div class="photo-slot ${valid ? 'accepted' : 'check'}">
        <button data-photo-slot="${i}" aria-label="Item ${i + 1} · ${label}" ${conflict ? 'aria-description="Conflict, change item"' : ''}>
          <b>${i + 1}</b>${box ? `<canvas data-crop="${i}" aria-hidden="true"></canvas>` : ''}
          ${item ? art(item, 'item') : icon('plus', 18)}<span>${label}${conflict ? '<small>Conflict · change item</small>' : ''}</span>
          ${icon('arrow', 15)}
        </button>
        ${!confirmed && item && !conflict ? `<button data-photo-confirm="${i}" aria-label="Confirm ${label} in slot ${i + 1}">Confirm</button>` : ''}
      </div>`
    })
    root.querySelector('.photo-slots').innerHTML = rows.join('')
    for (const canvas of root.querySelectorAll('[data-crop]'))
      crop(canvas, source, slots[canvas.dataset.crop].box)
    const remaining = !build.hero ? 'Choose hero' : !build.role ? 'Choose role' : ''
    root.querySelector('[role=status]').textContent = `${count}/6 ready${remaining ? ` · ${remaining}` : ''}`
    root.querySelector('[data-photo-review]').disabled = count < 6 || Boolean(remaining)
  }

  function picker(button) {
    const hero = button.hasAttribute('data-photo-hero')
    const crest = button.hasAttribute('data-photo-crest')
    const index = Number(button.dataset.photoSlot)
    const caption = hero ? 'Hero' : crest ? 'Crest' : `Item ${index + 1}`
    const entries = Array.from(hero ? db.heroes.values() : db.items.values())
      .filter((e) => hero || e.tier === (crest ? 'crest' : 'complete'))
      .sort((a, b) => a.name.localeCompare(b.name, 'en'))
    const box = slots[index]?.box
    const candidates = new Map((box?.candidates ?? []).map((c, i) => [c.id, i]))
    const editor = root.querySelector('.photo-editor')
    const panel = root.querySelector('.photo-picker')
    editor.hidden = true
    panel.hidden = false
    panel.innerHTML = `<div class="photo-back">
      <button class="link" data-photo-back>‹ Back</button>
      ${box ? '<canvas aria-hidden="true"></canvas>' : ''}
      <b>${caption}</b>
      ${crest ? '<button data-photo-pick="">No crest</button>' : ''}
    </div>
    <label class="search">${icon('search', 18)}
      <input type="search" aria-label="Search ${caption}" data-photo-search placeholder="Search by name" autocomplete="off" autocapitalize="off">
    </label><div class="photo-options"></div>`
    if (box) crop(panel.querySelector('canvas'), source, box)
    const list = panel.querySelector('.photo-options')
    const render = (text) => {
      const query = searchText(text)
      const rows = entries.filter((e) => searchText(e.name).includes(query))
      if (!query && candidates.size)
        rows.sort(
          (a, b) => (candidates.get(a.id) ?? candidates.size) - (candidates.get(b.id) ?? candidates.size),
        )
      list.innerHTML =
        rows
          .map(
            (e) => `<button data-photo-pick="${esc(e.id)}">
        ${art(e, hero ? 'hero' : crest ? 'crest' : 'item')}${esc(e.name)}</button>`,
          )
          .join('') || '<p>No matches</p>'
      list.scrollTop = 0
    }
    panel.querySelector('input').oninput = (event) => render(event.target.value)
    render('')
    panel.querySelector('[data-photo-back]').focus()
    panel.onclick = (event) => {
      const action = event.target.closest('button')
      if (!action) return
      if (action.dataset.photoPick != null) {
        const id = action.dataset.photoPick
        if (hero) build.hero = id
        else if (crest) build.crest = id
        else {
          build.items[index] = id
          slots[index].confirmed = true
        }
        draw()
      }
      panel.hidden = true
      panel.replaceChildren()
      editor.hidden = false
      const trigger = hero || crest ? button : editor.querySelector(`[data-photo-slot="${index}"]`)
      trigger.focus()
    }
  }

  root.onchange = (event) => {
    const file = event.target.files?.[0]
    if (file) read(undefined, file)
    if (event.target.hasAttribute('data-photo-role')) {
      build.role = event.target.value
      draw()
    }
  }
  root.onclick = (event) => {
    const button = event.target.closest('button')
    if (!button) return
    const { photoConfirm, photoRetake, photoManual, photoReview } = button.dataset
    if (photoRetake != null) intro()
    if (photoManual != null) edit([])
    if (button.matches('[data-photo-slot],[data-photo-hero],[data-photo-crest]')) picker(button)
    if (photoConfirm != null) {
      slots[photoConfirm].confirmed = true
      draw()
      root.querySelector(`[data-photo-slot="${photoConfirm}"]`).focus()
    }
    if (photoReview != null && !button.disabled) {
      // Keep corrected slots and crops until the dialog closes. Only the
      // confirmed player is handed to the simulation or saved.
      onReview(build, () => {
        open(shell, true)
        dialog.querySelector('.build-photo').replaceWith(root)
        root.querySelector('[data-photo-review]').focus({ preventScroll: true })
      })
    }
  }
  intro()
}
