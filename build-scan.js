import { squareCandidates } from './scan.js'
import { identifySlot, sampler, unpack } from './signatures.js'

const count = 6
let atlas

async function buildIcons() {
  if (atlas) return atlas
  const response = await fetch('./data/scan-catalog.json')
  if (!response.ok) throw new Error('Icon catalog unavailable')
  const { items } = await response.json()
  // The shop lists Alternator, while a scoreboard can show its evolution.
  // They share identical artwork. Keep other lookalikes in the comparison.
  if (items.alternata === items.alternator) delete items.alternata
  atlas = unpack(items)
  return atlas
}

function strip(x, y, pitch, slope = 0, frames = []) {
  // Use the full icon including the rim, not just its darker interior.
  const side = pitch * 0.96
  const slots = Array.from({ length: count }, (_, i) => ({
    x: frames[i]?.x ?? x + pitch * i,
    y: frames[i]?.y ?? y + slope * i,
    w: side,
    h: side,
  }))
  const centers = slots.map((slot) => slot.y)
  const top = Math.min(...centers) - side / 2
  return {
    rect: { x: x - pitch / 2, y: top, width: pitch * count, height: Math.max(...centers) + side / 2 - top },
    slots,
  }
}

// Final build is the top strip. The lower Alternatives and Situational
// strips may have more intact borders, so never rank rows by their artwork.
export function findBuildStrip(boxes) {
  for (const first of boxes.toSorted((a, b) => a.y - b.y)) {
    for (const last of boxes) {
      const pitch = (last.x - first.x) / (count - 1)
      const slope = (last.y - first.y) / (count - 1)
      if (pitch < first.w || pitch > first.w * 1.32 || Math.abs(slope) > pitch * 0.14) continue
      const frames = []
      let extra = false
      let above = 0
      for (const box of boxes) {
        if (box.w < pitch * 0.75 || box.w > pitch || Math.abs(box.h - first.h) > pitch * 0.2) continue
        const i = Math.round((box.x - first.x) / pitch)
        if (i < -1 || i > count) continue
        const dx = box.x - first.x - pitch * i
        const dy = box.y - first.y - slope * i
        if (i < 0 || i === count) {
          // A slightly separated crest indicates a scoreboard.
          if (Math.hypot(dx, dy) < pitch * 0.35) extra = true
        } else if (Math.hypot(dx, dy) < pitch * 0.15) frames[i] = box
        else if (Math.hypot(dx, dy + 2 * pitch) < pitch * 0.35) above++
      }
      // Fragments of a row above mean this could be an alternative list.
      if (extra || above >= 2 || !frames[count - 1] || frames.filter(Boolean).length < 3) continue
      return strip(first.x, first.y, pitch, slope, frames)
    }
  }
  return null
}

function manualStrip(canvas, { x, y, width, height }) {
  if (
    ![x, y, width, height].every(Number.isFinite) ||
    x < 0 ||
    y < 0 ||
    x + width > canvas.width ||
    y + height > canvas.height ||
    width < count * 10 ||
    height < 10
  )
    return null
  const pitch = width / count
  // Snap a hand-drawn selection to nearby frames if they agree with the
  // selection. Otherwise the drag itself sets all six centers.
  const inside = squareCandidates(canvas).filter(
    (box) => box.x >= x && box.x <= x + width && box.y >= y && box.y <= y + height,
  )
  return findBuildStrip(inside) ?? strip(x + pitch / 2, y + height / 2, pitch)
}

export async function scanBuild(canvas, rect) {
  const row = rect ? manualStrip(canvas, rect) : findBuildStrip(squareCandidates(canvas))
  if (!row) return null
  const pool = await buildIcons()
  const read = sampler()
  const slots = row.slots.map((box) => identifySlot(read, canvas, box, pool))
  if (!rect && slots.filter((slot) => slot.id).length < 3) return null
  return { rect: rect ?? row.rect, slots }
}
