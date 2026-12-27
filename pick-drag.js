const card = '.draft-seat[data-order-seat], .lane-player'
const seat = (node) => Number(node.dataset.orderSeat)

// Keep the actual button as the capture target so a tap still activates
// its normal action. In game, only the portrait captures vertical swipes.
export function bindPickDrag(root, swap, move) {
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
    source.style.removeProperty('--swap-y')
    target?.classList.remove('swap-target')
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id)
  }

  function cancel() {
    if (!drag) return
    suppressClick = true
    finish()
  }

  function preview(event) {
    const { source, row, x, y, lane } = drag
    const dx = event.clientX - x
    const dy = event.clientY - y
    if (!drag.active) {
      if (Math.hypot(dx, dy) < 9) return
      suppressClick = true
      if (drag.tapOnly || (!lane && Math.abs(dx) < 9)) return
      drag.active = true
      row.classList.add('swapping')
      source.classList.add('swap-origin')
    }
    const under = doc.elementFromPoint(event.clientX, event.clientY)
    let hit = under?.closest(lane ? '[data-lane]' : card)
    // Keep an already highlighted lane through the small gap between rows.
    // Leaving the column, entering a different row or cancelling still clears it.
    if (lane && under === row && drag.target) {
      const { left, right, top, bottom } = drag.target.getBoundingClientRect()
      const gap = Number.parseFloat(doc.defaultView.getComputedStyle(row).rowGap)
      const { clientX, clientY } = event
      if (clientX >= left && clientX <= right && clientY >= top - gap && clientY <= bottom + gap)
        hit = drag.target
    }
    // The central lane label accepts a drop from either side. An opposing
    // portrait never changes a role on our side.
    const dest =
      lane && hit?.matches('.lane-label')
        ? row.querySelector(`[data-side="${source.dataset.side}"][data-lane="${hit.dataset.lane}"]`)
        : hit
    const target =
      dest &&
      (dest !== source || (lane && hit.matches('.lane-label'))) &&
      dest.parentElement === row &&
      (!lane || dest.dataset.side === source.dataset.side)
        ? dest
        : null
    if (target !== drag.target) {
      drag.target?.classList.remove('swap-target')
      drag.target = target
      target?.classList.add('swap-target')
    }
    source.style.setProperty('--swap-x', `${dx}px`)
    if (lane) source.style.setProperty('--swap-y', `${dy}px`)
  }

  function begin(event) {
    if (drag) return cancel()
    suppressClick = false
    if (event.button !== 0 || !event.isPrimary || !root.contains(event.target)) return
    const button = event.target.closest('button[data-position], button[data-seat]')
    const source = button?.closest(card)
    if (!source) return
    const lane = source.dataset.lane
    // A name tap needs the same pointerup fallback as a portrait tap after
    // a swipe. Leave the name scrollable and never start a lane drag there.
    const tapOnly = lane && !event.target.closest('[data-drag-face]')
    if (tapOnly && event.pointerType !== 'touch') return
    drag = {
      tapOnly,
      lane,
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
    if (target?.dataset.lane) return move(Number(button.dataset.seat), target.dataset.lane)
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
