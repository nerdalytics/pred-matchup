import { categoryIcon, icon } from './icons.js'

function setValue(field, value, caption) {
  field.value = value
  field.querySelector('span').textContent = caption
  field.setAttribute('aria-description', caption)
}

document.addEventListener('click', (event) => {
  const field = event.target.closest('button[data-options]')
  if (!field) return
  const { options, groups, guide } = JSON.parse(field.dataset.options)
  const sheet = document.createElement('dialog')
  sheet.className = 'choice-sheet'
  sheet.setAttribute('aria-labelledby', 'choice-title')
  const numeric =
    field.hasAttribute('data-rank') || Object.values(options).every((caption) => /^\d+$/.test(caption))
  sheet.innerHTML = `<div class="row dialog-head">
    <h2 id="choice-title"></h2>
    <button class="quiet" aria-label="Cancel">${icon('close')}</button></div>
    <div class="choice-list"></div>`
  sheet.querySelector('h2').textContent = field.getAttribute('aria-label')
  const list = sheet.querySelector('.choice-list')
  const categories = field.hasAttribute('data-category')
  const roles = field.hasAttribute('data-score-role')
  list.classList.toggle('category-options', categories)
  list.classList.toggle('numeric', numeric)
  if (guide) {
    const subject = document.createElement('span')
    subject.className = 'profile-subject'
    subject.textContent = guide.subject
    sheet.querySelector('h2').append(subject)
    list.classList.add('profile-options')
  }
  for (const [id, name] of Object.entries(options)) {
    if (Object.hasOwn(groups, id)) {
      const group = document.createElement('small')
      group.textContent = groups[id]
      list.append(group)
    }
    const option = document.createElement('button')
    const active = id === field.value
    option.setAttribute('aria-pressed', String(active))
    option.dataset.option = id
    const rating = guide?.ratings[id]
    const caption = document.createElement('span')
    caption.textContent = name
    if (categories) caption.insertAdjacentHTML('afterbegin', categoryIcon(id))
    if (roles && id) caption.insertAdjacentHTML('afterbegin', icon(id, 17))
    if (active && !numeric) caption.insertAdjacentHTML('beforeend', icon('check', 16))
    option.append(caption)
    if (rating) {
      const badge = document.createElement('span')
      badge.dataset.fit = rating.fit
      badge.textContent = rating.label
      option.setAttribute('aria-label', name)
      option.setAttribute('aria-description', `${rating.label} · ${rating.reason}`)
      option.title = rating.reason
      option.append(badge)
    }
    list.append(option)
  }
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
