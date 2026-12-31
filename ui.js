import {categoryIcon, icon} from './icons.js'
import {perkImage} from './perk-images.js'
import {stackLimit} from './stacking.js'

export const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const selected = yes => `aria-pressed="${yes}"`
export const title = (mark, label) => `<h2>${icon(mark, 23)}${esc(label)}</h2>`
export const control = (label, action) => `<button class="link" data-do="${action}">${label}${icon('arrow', 15)}</button>`

// Artwork is decorative. Announce the limit on the labelled control or tile
// without changing its accessible name or losing its existing description.
export function stackDescription(id, description) {
  const text = [description, stackLimit(id)?.label].filter(Boolean).join(' · ')
  return text ? ` aria-description="${esc(text)}"` : ''
}

// Keep text usable when the browser is offline or a third-party image is missing.
export function art(row, css = '') {
  const initials = row.name.split(' ').map(part => part[0]).slice(0, 2).join('')
  const image = perkImage(row)
  const picture = image ? `<img loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="" src="${esc(image)}">` : ''
  const limit = (row.tier || css === 'item') && stackLimit(row.id)
  const hint = limit ? ` title="${esc(row.name)} · ${esc(limit.label)}"` : ''
  const type = limit?.type
  const mark = type ? categoryIcon(type, '0.85em') : ''
  const badge = limit ? `<span class="stack-limit${type ? ` ${type}` : ''}">${mark}${limit.value}</span>` : ''
  return `<span class="art ${css}" aria-hidden="true"${hint}><b>${esc(initials)}</b>${picture}${badge}</span>`
}
