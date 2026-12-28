import { esc } from './ui.js'
import { icon } from './icons.js'

export const numbers = (count) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [i + 1, String(i + 1)]))
export const names = (values) => Object.fromEntries(values.map((value) => [value, value]))

// Keep the selected caption and accessible description in sync with the stored value.
export function choiceButton(label, attrs, options, current, groups = {}, guide) {
  const value = Object.hasOwn(options, current) ? String(current) : Object.keys(options)[0]
  const caption = esc(options[value])
  return `<button type="button" class="pick-field" ${attrs} aria-label="${esc(label)}" aria-description="${caption}"
    value="${esc(value)}" aria-haspopup="dialog" data-options="${esc(JSON.stringify({ options, groups, guide }))}">
    <span>${caption}</span>${icon('down', 15)}</button>`
}

export function setValue(field, value, caption) {
  field.value = value
  field.querySelector('span').textContent = caption
  field.setAttribute('aria-description', caption)
}
