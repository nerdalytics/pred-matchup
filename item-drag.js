const slot = '.gear > button[data-slot], .quick-slots > button[data-quick-slot]'
const index = (button) => Number(button.dataset.quickSlot ?? button.dataset.slot)
const quick = (button) => button.hasAttribute('data-quick-slot')

function destination(doc, row, x, y) {
  const under = doc.elementFromPoint(x, y)
  // Split the narrow gutters between adjacent slots. Never drop into
  // a different inventory, even if another player is under the pointer.
  if (under === row) {
    const { left, width } = row.getBoundingClientRect()
    return row.children[Math.floor(((x - left) / width) * row.children.length)]
  }
  const button = under?.closest(slot)
  return button?.parentElement === row ? button : null
}

// Both inventories redraw after an edit. Capture on the original button
// and leave the DOM order untouched until the release commits one move.
export function bindItemDrag(doc, move) {
  let drag
  let suppressClick = false

  // Claim only horizontal item moves. A browser interpreting a fast swipe
  // as a fling can otherwise consume the next tap on Record or Undo.
  function preventSwipe(event) {
    if (drag?.ghost && event.cancelable) event.preventDefault()
  }

  function finish() {
    const { source, row, target, ghost, id } = drag
    drag = undefined
    source.removeEventListener('touchmove', preventSwipe)
    ghost?.remove()
    row.classList.remove('item-moving')
    source.classList.remove('item-origin')
    target?.classList.remove('item-destination')
    if (source.hasPointerCapture(id)) source.releasePointerCapture(id)
  }

  function cancel() {
    if (!drag) return
    suppressClick = true
    finish()
  }

  function preview(event) {
    const { source, row } = drag
    const { clientX: x, clientY: y } = event
    if (!source.isConnected) return cancel()
    if (!drag.ghost) {
      const dx = Math.abs(x - drag.x)
      const dy = Math.abs(y - drag.y)
      if (Math.max(dx, dy) < 9) return
      if (dy > dx) return cancel()
      suppressClick = true
      row.classList.add('item-moving')
      source.classList.add('item-origin')
      const ghost = source.querySelector('.art').cloneNode(true)
      ghost.classList.add('item-ghost')
      // A regular body overlay would be behind a modal shop.
      ;(source.closest('dialog') ?? doc.body).append(ghost)
      drag.ghost = ghost
    }
    drag.ghost.style.transform = `translate(${x}px, ${y}px) translate(-50%, ${y < 70 ? '15%' : '-115%'})`
    const target = destination(doc, row, x, y)
    if (target === drag.target) return
    drag.target?.classList.remove('item-destination')
    drag.target = target
    if (target !== source) target?.classList.add('item-destination')
  }

  doc.addEventListener('pointerdown', (event) => {
    if (drag) return cancel()
    suppressClick = false
    const source = event.target.closest(slot)
    if (!source?.hasAttribute('data-movable') || event.button !== 0 || !event.isPrimary) return
    drag = { source, row: source.parentElement, id: event.pointerId, x: event.clientX, y: event.clientY }
    if (event.pointerType === 'touch') source.addEventListener('touchmove', preventSwipe, { passive: false })
    source.setPointerCapture(event.pointerId)
  })
  doc.addEventListener('pointermove', (event) => {
    if (event.pointerId === drag?.id) preview(event)
  })
  doc.addEventListener('pointerup', (event) => {
    if (event.pointerId !== drag?.id) return
    preview(event)
    if (!drag) return
    const { source, target, ghost } = drag
    finish()
    if (target && source !== target) return move(index(source), index(target), quick(source))
    // As with lane swaps, complete a touch tap even if the browser omits
    // the click after a drag. Suppress the matching compatibility click.
    if (!ghost && event.pointerType === 'touch') {
      suppressClick = true
      source.click()
    }
  })
  for (const type of ['pointercancel', 'lostpointercapture']) {
    doc.addEventListener(type, (event) => {
      if (event.pointerId === drag?.id) cancel()
    })
  }
  doc.defaultView.addEventListener('blur', cancel)
  doc.addEventListener(
    'click',
    (event) => {
      if (!suppressClick || !event.detail) return
      suppressClick = false
      event.preventDefault()
      event.stopImmediatePropagation()
    },
    true,
  )
  doc.addEventListener('keydown', (event) => {
    if (drag) {
      if (event.key === 'Escape') {
        event.preventDefault()
        cancel()
      }
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    const source = event.target.closest(slot)
    if (!source?.hasAttribute('data-movable')) return
    event.preventDefault()
    const from = index(source)
    const to = from + (event.key === 'ArrowLeft' ? -1 : 1)
    if (source.parentElement.children[to]) move(from, to, quick(source))
  })
}
