import { galleryEntries, iconDetails } from './gallery.js'
import { icon } from './icons.js'
import { choices } from './loadout.js'
import { art, esc, stackDescription } from './ui.js'

export function buildPicks(db, p) {
  const { minors, augment } = choices(db, p)
  return {
    crest: db.items.get(p.crest),
    eternal: db.eternals.get(p.eternal),
    first: minors[0],
    second: minors[1],
    augment,
  }
}

// Blessings belong to a row of a particular Eternal. Neither the artwork
// nor the displayed name necessarily identifies the selected perk.
const iconKey = (kind, id, owner, row) => [kind, owner, row, id].filter(Boolean).join(':')
const catalogs = new WeakMap()

export function buildIconIndex(db) {
  if (!catalogs.has(db)) {
    const index = new Map()
    for (const row of galleryEntries(db)) {
      if (row.kind !== 'ability')
        index.set(iconKey(row.kind, row.entry.id, row.owner?.id, row.blessingRow), row)
    }
    catalogs.set(db, index)
  }
  return catalogs.get(db)
}

export function buildIcon(entry, key, { player, proposed, caption } = {}) {
  const row = key === 'first' ? 1 : key === 'second' ? 2 : undefined
  const owner = row ? player.eternal : key === 'augment' ? player.hero : undefined
  const kind = row ? 'minor' : key
  const id = iconKey(kind, entry.id, owner, row)
  const name = esc((proposed ? 'Proposed ' : '') + entry.name)
  const label = caption ? '' : ` aria-label="${name}" title="${name}"`
  return `<button type="button" class="save-tile" data-build-icon="${esc(id)}" aria-haspopup="dialog"${label}${proposed ? ' data-planned' : ''}${entry.tier ? stackDescription(entry.id) : ''}>${art(entry, kind)}${caption ? `<span>${esc(caption)}</span>` : ''}</button>`
}

// A second native dialog leaves the tournament, its scroll position and
// any live comparison mounted. Recipe navigation stays local to this sheet.
export function inspectBuildIcon(db, trigger) {
  const index = buildIconIndex(db)
  const entry = index.get(trigger.dataset.buildIcon)
  if (!entry) return
  const sheet = document.createElement('dialog')
  sheet.className = 'build-description'
  sheet.innerHTML = `<div class="row dialog-head">
    <h2>Icon details</h2><button class="link" data-parent hidden></button>
    <button class="quiet" aria-label="Close">${icon('close')}</button>
    </div><div class="icon-info"></div>`
  const title = sheet.querySelector('h2')
  const back = sheet.querySelector('[data-parent]')
  const close = sheet.querySelector('.quiet')
  const info = sheet.querySelector('.icon-info')
  const trail = [{ row: entry }]
  function show() {
    const current = trail.at(-1)
    const parent = trail.at(-2)
    sheet.setAttribute('aria-label', current.row.entry.name)
    title.hidden = !!parent
    back.hidden = !parent
    if (parent) back.textContent = `‹ ${parent.row.entry.name}`
    info.innerHTML = iconDetails(current.row)
    info.scrollTop = current.top ?? 0
    const part = info.querySelectorAll('[data-recipe-item]')[current.part]
    const focus = part ?? (parent ? back : close)
    focus.focus({ preventScroll: true })
  }
  back.onclick = () => {
    trail.pop()
    show()
  }
  close.onclick = () => sheet.close()
  sheet.onclick = (event) => {
    if (event.target === sheet) return sheet.close()
    const button = event.target.closest('button')
    if (button?.dataset.coverageNumber)
      return window.open(`./#coverage/${button.dataset.coverageNumber}`, '_blank', 'noopener')
    if (!button?.dataset.recipeItem) return
    const row = index.get(iconKey('item', button.dataset.recipeItem))
    if (!row) return
    const current = trail.at(-1)
    current.top = info.scrollTop
    current.part = [...info.querySelectorAll('[data-recipe-item]')].indexOf(button)
    trail.push({ row })
    show()
  }
  sheet.onclose = () => {
    sheet.remove()
    trigger.focus({ preventScroll: true })
  }
  document.body.append(sheet)
  show()
  sheet.showModal()
}
