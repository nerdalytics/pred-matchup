import { allied } from './lineup.js'

const index = (button) => Number(button.dataset.fighter)
const name = (button) => button.querySelector('.fighter-name b')?.textContent
const unavailable = (source) =>
  source.dataset.autoAid || `No targeted heal or shield modeled for ${name(source)}`
const linkable = '[data-fighter][data-linkable]'

// Capture on the initiating card so a release in the gutter, outside the
// board, or after a canceled drag can never toggle another card.
export function bindAim(root, assign, notify) {
  let drag
  let swallowClick = false

  function preview(event) {
    const { board, source, trace, label } = drag
    const { clientX, clientY } = event
    if (!drag.active) {
      if (Math.hypot(clientX - drag.x, clientY - drag.y) < 9) return
      drag.active = true
      swallowClick = true
      board.classList.add('aiming')
      source.classList.add('origin')
      label.parentElement.classList.add('aiming')
    }
    const hit = document.elementFromPoint(clientX, clientY)?.closest(linkable)
    const target = hit && board.contains(hit) && hit !== source ? hit : null
    const same = target && allied(index(source), index(target))
    const invalid = same && !source.hasAttribute('data-can-aid')
    if (target !== drag.target) {
      drag.target?.classList.remove('recipient', 'blocked')
      drag.target = target
      target?.classList.add(invalid ? 'blocked' : 'recipient')
      board.classList.toggle('helping', !!same && !invalid)
      const repeated =
        target && board.querySelector(`.preferred[data-from="${index(source)}"][data-to="${index(target)}"]`)
      const verb = repeated ? 'Clear' : same ? 'Help' : 'Focus'
      label.textContent = invalid
        ? unavailable(source)
        : target
          ? `${verb} · ${name(source)} → ${name(target)}`
          : `${name(source)} · Drop on a fighter`
    }
    const origin = board.getBoundingClientRect()
    const start = source.getBoundingClientRect()
    const side = index(source) < 5 ? 1 : -1
    const x = (side > 0 !== !!same ? start.right : start.left) - origin.left
    const y = start.top + start.height / 2 - origin.top
    const end = target?.getBoundingClientRect()
    const toX = (end ? (index(target) < 5 !== !!same ? end.right : end.left) : clientX) - origin.left
    const toY = (end ? end.top + end.height / 2 : clientY) - origin.top
    const bend = side * (same ? -Math.min(22, origin.width * 0.058) : Math.abs(toX - x) * 0.48)
    trace
      .querySelector('path')
      .setAttribute(
        'd',
        `M ${x} ${y} C ${x + bend} ${y}, ${toX + (same ? bend : -bend)} ${toY}, ${toX} ${toY}`,
      )
    trace.querySelector('circle').setAttribute('cx', toX)
    trace.querySelector('circle').setAttribute('cy', toY)
  }

  function cancel() {
    if (!drag) return
    const { source, board, target, id, label } = drag
    drag = undefined
    source.classList.remove('origin')
    target?.classList.remove('recipient', 'blocked')
    board.classList.remove('aiming', 'helping')
    label.parentElement.classList.remove('aiming')
    label.textContent = ''
    if (source.hasPointerCapture(id)) source.releasePointerCapture(id)
  }

  root.addEventListener('pointerdown', (event) => {
    if (drag) {
      swallowClick = true
      cancel()
      return
    }
    swallowClick = false
    const source = event.target.closest(linkable)
    if (!source || event.button !== 0 || !event.isPrimary) return
    const board = source.closest('.lineup-board')
    drag = {
      source,
      board,
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      label: board.closest('.duel').querySelector('[data-drag-label]'),
      trace: board.querySelector('.drag-trace'),
    }
    source.setPointerCapture(event.pointerId)
  })
  root.addEventListener('pointermove', (event) => {
    if (event.pointerId === drag?.id) preview(event)
  })
  root.addEventListener('pointerup', (event) => {
    if (event.pointerId !== drag?.id) return
    preview(event)
    const { source, target, active } = drag
    cancel()
    // A quick tap where a drag just ended can lose its compatibility
    // click on touch screens. Complete the tap here and consume any echo.
    if (!active && event.pointerType === 'touch') {
      swallowClick = true
      source.click()
      return
    }
    if (!active || !target) return
    if (allied(index(source), index(target)) && !source.hasAttribute('data-can-aid')) {
      notify(unavailable(source))
      return
    }
    assign(index(source), index(target))
  })
  for (const type of ['pointercancel', 'lostpointercapture'])
    root.addEventListener(type, (event) => {
      if (event.pointerId === drag?.id) cancel()
    })
  window.addEventListener('blur', cancel)
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && drag) {
      swallowClick = true
      cancel()
    }
  })
  root.addEventListener('dragstart', (event) => {
    if (event.target.closest('[data-fighter]')) event.preventDefault()
  })
  root.addEventListener(
    'click',
    (event) => {
      if (swallowClick && event.detail) {
        event.preventDefault()
        event.stopImmediatePropagation()
        swallowClick = false
        return
      }
      const line = event.target.closest('.preferred-link')?.querySelector('[data-from]')
      if (line) assign(Number(line.dataset.from), Number(line.dataset.to))
    },
    true,
  )
}
