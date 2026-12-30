import { art, esc, selected } from './ui.js'
import { icon } from './icons.js'
import { abilities } from './stats-view.js'

// The game calls the saved "alternative" slot Alternate. Bind by slot, never
// by the order of icons on screen. Sources and exceptions in data/abilities.md.
const layouts = {
  ps: {
    name: 'PlayStation',
    primary: 'L1',
    secondary: 'L2',
    alternative: 'R1',
    ultimate: 'L1 + R1',
    basic: 'R2',
    blink: 'Triangle',
  },
  xbox: {
    name: 'Xbox',
    primary: 'LB',
    secondary: 'LT',
    alternative: 'RB',
    ultimate: 'LB + RB',
    basic: 'RT',
    blink: 'Y',
  },
  pc: {
    name: 'Keyboard',
    primary: 'Q',
    secondary: 'E',
    alternative: 'RMB',
    ultimate: 'R',
    basic: 'LMB',
    blink: '4',
  },
}

export const defaultLayout = 'ps'
export const isLayout = (id) => typeof id === 'string' && Object.hasOwn(layouts, id)

// Keep the shape independent of emoji fonts and expose its name to screen readers.
const shapes = {
  Triangle: '<path d="M12 3 22 20H2Z"/>',
  Square: '<rect x="4" y="4" width="16" height="16"/>',
  Circle: '<circle cx="12" cy="12" r="9"/>',
  Cross: '<path d="m5 5 14 14M19 5 5 19"/>',
}

function buttonFace(name) {
  if (!Object.hasOwn(shapes, name)) return name
  return `<svg class="ps-face" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"
    role="img" aria-label="${name}">${shapes[name]}</svg>`
}

export function keycap(slot, layout = defaultLayout) {
  const keys = layouts[layout]
  if (!Object.hasOwn(keys, slot)) return ''
  return `<kbd data-binding="${slot}">${buttonFace(keys[slot])}</kbd>`
}

// Only annotate explicit slot references. Leave names like Alternate Reality intact.
export function abilityText(text, layout) {
  return esc(text).replace(
    /\b(primary|secondary|alternate|ultimate) (ability|cooldown)\b/gi,
    (phrase, label) => {
      const slot = label.toLowerCase()
      return `${phrase} ${keycap(slot === 'alternate' ? 'alternative' : slot, layout)}`
    },
  )
}

export function layoutPicker(layout = defaultLayout) {
  return `<div class="layout-picker" role="group" aria-label="Default controls">
    ${Object.entries(layouts)
      .map(
        ([id, keys]) =>
          `<button type="button" data-layout="${id}" ${selected(layout === id)}>${keys.name}</button>`,
      )
      .join('')}
  </div>`
}

export function mouseKeys(layout) {
  return `<span class="layout-note" data-mouse-keys ${layout === 'pc' ? '' : 'hidden'}>LMB = left mouse button · RMB = right mouse button</span>`
}

// Update the open sheet and the page beneath it without moving focus,
// closing the rank editor or restarting a simulation.
export function syncLayout(root, layout) {
  for (const button of root.querySelectorAll('[data-layout]'))
    button.setAttribute('aria-pressed', String(button.dataset.layout === layout))
  for (const key of root.querySelectorAll('kbd[data-binding]'))
    key.innerHTML = buttonFace(layouts[layout][key.dataset.binding])
  for (const note of root.querySelectorAll('[data-ps-keys]')) note.hidden = layout !== 'ps'
  for (const note of root.querySelectorAll('[data-mouse-keys]')) note.hidden = layout !== 'pc'
  for (const note of root.querySelectorAll('[data-combo]')) note.hidden = layout === 'pc'
}

export function controlsSheet(db, p, layout) {
  const entries = db.abilities[p.hero]
  const blink =
    p.hero === 'phase' ? 'Essence Catalyst' : p.items.includes('warp-stream') ? 'Tele-Blink' : 'Blink'
  return `<div class="controls-sheet">
    ${layoutPicker(layout)}
    <ul>${Object.entries(abilities)
      .map(([slot, label]) => {
        const info = entries[slot]
        return `<li data-control-row="${slot}">${art(info)}
        <div><small>${label}</small><strong>${esc(info.name)}</strong></div>
        ${keycap(slot, layout) || '<span class="no-binding">No dedicated button</span>'}</li>`
      })
      .join('')}
    <li data-control-row="blink"><span class="blink-icon">${icon('spark', 21)}</span>
      <div><small>Movement</small><strong>${blink}</strong></div>${keycap('blink', layout)}</li>
    <li role="presentation" class="layout-note">
      <div data-ps-keys ${layout === 'ps' ? '' : 'hidden'}>
        <span>${buttonFace('Square')} Crest</span>
        <span>${buttonFace('Circle')} Modifier</span>
        <span>${buttonFace('Cross')} Jump</span>
      </div>
      <span data-combo ${layout === 'pc' ? 'hidden' : ''}>Press both buttons together for Ultimate.</span>
      ${mouseKeys(layout)}
      <div>Instant changes when a skill fires.</div>
    </li>
    </ul>
  </div>`
}
