import {icon} from './icons.js'
import {perkImage} from './perk-images.js'

export const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const selected = yes => `aria-pressed="${yes}"`
export const title = (mark, label) => `<h2>${icon(mark, 23)}${esc(label)}</h2>`
export const control = (label, action) => `<button class="link" data-do="${action}">${label}${icon('arrow', 15)}</button>`

// Keep text usable when the browser is offline or a third-party image is missing.
export function art(row, css = '') {
  const initials = row.name.split(' ').map(part => part[0]).slice(0, 2).join('')
  const image = perkImage(row)
  const picture = image ? `<img loading="lazy" decoding="async" referrerpolicy="no-referrer" alt="" src="${esc(image)}">` : ''
  return `<span class="art ${css}" aria-hidden="true"><b>${esc(initials)}</b>${picture}</span>`
}
