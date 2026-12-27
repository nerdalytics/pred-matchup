import assert from 'node:assert/strict'
import test from 'node:test'
import { bindPickDrag } from '../pick-drag.js'

// Two rows of buttons, deliberately out of seat order. The browser suite
// covers real hit testing. Here we can force interrupted pointer sequences.
function fixture() {
  const events = {}
  const swaps = []
  const taps = []
  const on = (name, fn) => {
    events[name] = fn
  }
  const classes = () => Object.assign(new Set(), { remove: Set.prototype.delete })
  const rows = [{ classList: classes() }, { classList: classes() }]
  const cards = [3, 0, 4, 9, 6].map((seat) => {
    const card = {
      parentElement: rows[Number(seat >= 5)],
      dataset: { orderSeat: String(seat) },
      classList: classes(),
      style: Object.assign(new Map(), {
        setProperty: Map.prototype.set,
        removeProperty: Map.prototype.delete,
      }),
      closest: () => card,
    }
    const button = {
      closest: () => card,
      click: () => taps.push(seat),
      setPointerCapture: (id) => {
        card.capture = id
      },
      hasPointerCapture: (id) => card.capture === id,
      releasePointerCapture: () => {
        delete card.capture
      },
    }
    card.art = { closest: () => button }
    card.name = { closest: (selector) => (selector === '[data-drag-face]' ? null : button) }
    return card
  })
  const ownerDocument = {
    addEventListener: on,
    defaultView: { addEventListener: on },
    elementFromPoint: (x) => cards[Math.floor(x / 60)],
  }
  const root = {
    addEventListener: on,
    contains: (node) => cards.some((c) => c.art === node || c.name === node),
    ownerDocument,
  }
  bindPickDrag(root, (from, to) => swaps.push([from, to]))
  function send(type, x = 30, props = {}) {
    const event = {
      target: ownerDocument.elementFromPoint(x)?.art,
      pointerId: 7,
      clientX: x,
      clientY: 40,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      preventDefault() {
        this.prevented = true
      },
      stopImmediatePropagation() {
        this.stopped = true
      },
      ...props,
    }
    events[type](event)
    return event
  }
  function clean() {
    for (const card of cards) {
      assert.equal(card.capture, undefined)
      assert.equal(card.parentElement.classList.size + card.classList.size + card.style.size, 0)
    }
  }
  return { send, cards, swaps, taps, clean }
}

test('drag previews the current target, then swaps identities at the release point once', () => {
  const { send, cards, swaps, clean } = fixture()
  send('pointerdown')
  send('pointermove', 90)
  assert.ok(cards[0].classList.has('swap-origin'))
  assert.ok(cards[1].classList.has('swap-target'))
  assert.equal(cards[0].style.get('--swap-x'), '60px')
  send('pointermove', 150)
  assert.ok(!cards[1].classList.has('swap-target'))
  send('pointerup', 90)
  assert.deepEqual(swaps, [[3, 0]])
  clean()
  assert.ok(send('click', 90, { detail: 1 }).stopped)
  send('pointerdown', 270)
  send('pointerup', 210)
  assert.deepEqual(swaps, [
    [3, 0],
    [6, 9],
  ])
  clean()
})

test('outside drops, the other row and a return to the source never commit or open a picker', () => {
  const { send, swaps, taps, clean } = fixture()
  for (const x of [30, 210, 410]) {
    send('pointerdown')
    send('pointermove', 90)
    send('pointerup', x, { pointerType: 'touch' })
    assert.ok(send('click', x, { detail: 1 }).prevented)
    clean()
  }
  assert.deepEqual(swaps, [])
  assert.deepEqual(taps, [])
})

test('second fingers, lost capture, scrolling, focus loss and Escape cancel pending swaps', () => {
  const { send, swaps, clean } = fixture()
  for (const type of ['pointerdown', 'lostpointercapture', 'pointercancel', 'blur', 'keydown']) {
    send('pointerdown')
    send('pointermove', 90)
    send(type, 90, type === 'pointerdown' ? { pointerId: 8, isPrimary: false } : { key: 'Escape' })
    send('pointerup', 90)
    clean()
  }
  assert.deepEqual(swaps, [])
})

test('tiny movements leave a single tap, scroll gestures never activate a button', () => {
  const { send, taps, swaps, clean } = fixture()
  send('pointerdown')
  assert.ok(send('dragstart').prevented)
  assert.ok(send('selectstart').prevented)
  send('pointerup', 33, { pointerType: 'touch' })
  assert.deepEqual(taps, [3])
  assert.ok(!send('click', 30, { detail: 0 }).stopped)
  assert.ok(send('click', 30, { detail: 1 }).stopped)
  send('pointerdown')
  send('pointerup', 32, { clientY: 120, pointerType: 'touch' })
  send('pointerdown')
  send('pointerup')
  assert.ok(!send('click', 30, { detail: 1 }).stopped)
  assert.ok(!send('selectstart', 30, { target: {} }).prevented)
  assert.deepEqual(taps, [3])
  assert.deepEqual(swaps, [])
  clean()
})

test('touching a lane name activates it once even without a browser click, and still allows scrolling', () => {
  const { send, cards, swaps, taps, clean } = fixture()
  cards[0].dataset.lane = 'Offlane'
  const touch = { pointerType: 'touch', target: cards[0].name }
  send('pointerdown', 30, touch)
  send('pointerup', 30, touch)
  assert.deepEqual(taps, [3])
  assert.ok(send('click', 30, { detail: 1 }).stopped)
  send('pointerdown', 30, touch)
  send('pointermove', 30, { ...touch, clientY: 120 })
  assert.equal(cards[0].parentElement.classList.size, 0)
  send('pointerup', 30, { ...touch, clientY: 120 })
  send('pointerdown', 30, touch)
  send('pointercancel', 30, touch)
  send('pointerup', 30, touch)
  assert.deepEqual(taps, [3])
  assert.deepEqual(swaps, [])
  clean()
})
