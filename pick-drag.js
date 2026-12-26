const card = '.draft-seat[data-order-seat]'
const seat = (node) => Number(node.dataset.orderSeat)

// Keep the actual button as the capture target so a tap still activates
// its normal action. A horizontal drag only changes the draft positions.
export function bindPickDrag(root, swap) {
  const doc = root.ownerDocument
  let drag
  let suppressClick = false

  function finish() {
    if (!drag) return
    const { button, source, target, id, row } = drag
    drag = undefined
    row.classList.remove('swapping')
    source.classList.remove('swap-origin')
    source.style.removeProperty('--swap-x')
    target?.classList.remove('swap-target')
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id)
  }

  function cancel() {
    if (!drag) return
    suppressClick = true
    finish()
  }

  function preview(event) {
    const { source, row, x, y } = drag
    const dx = event.clientX - x
    if (!drag.active) {
      if (Math.hypot(dx, event.clientY - y) < 9) return
      suppressClick = true
      if (Math.abs(dx) < 9) return
      drag.active = true
      row.classList.add('swapping')
      source.classList.add('swap-origin')
    }
    // The moving card ignores hit testing. Only siblings in this team's
    // row are legal drops, even when both teams share the same line.
    const hit = doc.elementFromPoint(event.clientX, event.clientY)?.closest(card)
    const target = hit && hit !== source && hit.parentElement === row ? hit : null
    if (target !== drag.target) {
      drag.target?.classList.remove('swap-target')
      drag.target = target
      target?.classList.add('swap-target')
    }
    source.style.setProperty('--swap-x', `${dx}px`)
  }

  function begin(event) {
    if (drag) return cancel()
    suppressClick = false
    if (event.button !== 0 || !event.isPrimary || !root.contains(event.target)) return
    const button = event.target.closest('button[data-position], button[data-seat]')
    const source = button?.closest(card)
    if (!source) return
    drag = {
      button,
      source,
      row: source.parentElement,
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
    }
    button.setPointerCapture(event.pointerId)
  }

  doc.addEventListener('pointerdown', begin, true)
  root.addEventListener('pointermove', (event) => {
    if (event.pointerId === drag?.id) preview(event)
  })
  root.addEventListener('pointerup', (event) => {
    if (event.pointerId !== drag?.id) return
    preview(event)
    const { source, target, button } = drag
    finish()
    if (target) return swap(seat(source), seat(target))
    // Touch browsers can omit the click immediately after a swipe.
    // Complete a tap here and consume any compatibility click, even if
    // it lands on a hero picker that the tap just opened.
    if (!suppressClick && event.pointerType === 'touch') {
      suppressClick = true
      button.click()
    }
  })
  for (const type of ['pointercancel', 'lostpointercapture']) {
    doc.addEventListener(type, (event) => {
      if (event.pointerId === drag?.id) cancel()
    })
  }
  doc.defaultView.addEventListener('blur', cancel)
  doc.defaultView.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') cancel()
  })
  for (const type of ['dragstart', 'selectstart']) {
    root.addEventListener(type, (event) => {
      if (drag || event.target.closest?.(card)) event.preventDefault()
    })
  }
  doc.addEventListener(
    'click',
    (event) => {
      if (suppressClick && event.detail) {
        event.preventDefault()
        event.stopImmediatePropagation()
        suppressClick = false
      }
    },
    true,
  )
}
