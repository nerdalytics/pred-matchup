import { esc, selected } from './ui.js'
import { icon } from './icons.js'

function setValue(field, value, caption) {
  field.value = value
  field.querySelector('span').textContent = caption
  field.setAttribute('aria-description', caption)
}

document.addEventListener('click', (event) => {
  const field = event.target.closest('button[data-options]')
  if (!field) return
  const { options, groups } = JSON.parse(field.dataset.options)
  const sheet = document.createElement('dialog')
  sheet.className = 'choice-sheet'
  sheet.setAttribute('aria-labelledby', 'choice-title')
  const numeric = Object.keys(options).every((id) => /^\d+$/.test(id))
  sheet.innerHTML = `<div class="row dialog-head">
    <h2 id="choice-title">${esc(field.getAttribute('aria-label'))}</h2>
    <button class="quiet" aria-label="Cancel">${icon('close')}</button></div>
    <div class="choice-list ${numeric ? 'numeric' : ''}">${Object.entries(options)
      .map(([id, name]) => {
        const active = id === field.value
        const group = Object.hasOwn(groups, id) ? `<small>${esc(groups[id])}</small>` : ''
        return `${group}<button data-option="${esc(id)}" ${selected(active)}>${esc(name)}${active && !numeric ? icon('check', 16) : ''}</button>`
      })
      .join('')}</div>`
  sheet.addEventListener('close', () => sheet.remove(), { once: true })
  sheet.addEventListener('click', (e) => {
    const button = e.target.closest('button')
    if (!button && e.target !== sheet) return
    const id = button?.dataset.option
    sheet.close()
    if (id == null || id === field.value) return
    const previous = field.value
    setValue(field, id, options[id])
    // A mode change may require confirmation before it takes effect.
    if (!field.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }))) {
      setValue(field, previous, options[previous])
    }
  })
  document.body.append(sheet)
  sheet.showModal()
  sheet.querySelector('[aria-pressed=true]').focus({ preventScroll: true })
  sheet.querySelector('[aria-pressed=true]').scrollIntoView({ block: 'nearest' })
})
