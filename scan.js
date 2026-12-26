import { sampler, unpack, identify, identifySlot } from './signatures.js'

function fullyVisible({ x, y, w, h }, width, height) {
  return x - w / 2 >= 3 && x + w / 2 <= width - 3 && y - h / 2 >= 3 && y + h / 2 <= height - 3
}

// A flat crop could be a tooltip. Only an observed square with a dark,
// neutral interior and a brighter rim on all four sides can confirm a sale.
function emptyFrame(pixels, gray, width, { x, y, w, h }) {
  if (Math.min(w, h) < 28) return false
  const at = (u, v) => Math.floor(x + u) + Math.floor(y + v) * width
  const threshold = Math.max(65, gray[at(0, 0)] + 30)
  for (let i = -2; i <= 2; i++) {
    const u = (i * w) / 7
    const v = (i * h) / 7
    for (let j = -2; j <= 2; j++) {
      const p = 4 * at(u, (j * h) / 7)
      const high = Math.max(pixels[p], pixels[p + 1], pixels[p + 2])
      if (high > 65 || high - Math.min(pixels[p], pixels[p + 1], pixels[p + 2]) > 32) return false
    }
    // The detected bounding box can be a couple of pixels off the rim.
    for (const sign of [-1, 1]) {
      let horizontal = false
      let vertical = false
      for (let d = -2; d <= 2; d++) {
        horizontal ||= gray[at(u, sign * (h / 2 + d))] > threshold
        vertical ||= gray[at(sign * (w / 2 + d), v)] > threshold
      }
      if (!horizontal || !vertical) return false
    }
  }
  return true
}

// Each inventory has dark square interiors separated by lighter borders.
// Try several brightness levels to tolerate glare and translucent backgrounds.
// Reuse the same queue and mask for all four-connected flood fills.
export function squareCandidates(canvas) {
  const { width: w, height: h } = canvas
  if (!w || !h || w * h > 4096 * 1024) return []
  const pixels = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data
  const gray = new Uint8Array(w * h),
    visiting = new Uint8Array(w * h),
    queue = new Uint32Array(w * h)
  for (let i = 0; i < gray.length; i++)
    gray[i] = (pixels[4 * i] * 3 + pixels[4 * i + 1] * 6 + pixels[4 * i + 2]) / 10
  const boxes = []
  for (const light of [72, 99, 51, 127, 38, 160]) {
    for (let i = 0; i < gray.length; i++) visiting[i] = +(gray[i] < light)
    for (let y = 0; y < h; y++) visiting[y * w] = visiting[(y + 1) * w - 1] = 0
    for (let i = 0; i < gray.length; i++) {
      if (!visiting[i]) continue
      let minX = w,
        maxX = 0,
        minY = h,
        maxY = 0
      let n = 1
      queue[0] = i
      visiting[i] = 0
      for (let j = 0; j < n; j++) {
        const p = queue[j]
        const x = p % w,
          y = Math.floor(p / w)
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        if (visiting[p - 1]) {
          queue[n++] = p - 1
          visiting[p - 1] = 0
        }
        if (visiting[p + 1]) {
          queue[n++] = p + 1
          visiting[p + 1] = 0
        }
        if (visiting[p - w]) {
          queue[n++] = p - w
          visiting[p - w] = 0
        }
        if (visiting[p + w]) {
          queue[n++] = p + w
          visiting[p + w] = 0
        }
      }
      const width = maxX - minX + 1,
        height = maxY - minY + 1
      if (
        width < w / 64 ||
        width > w / 11 ||
        height < width * 0.8 ||
        height > width * 1.15 ||
        n < width * height * 0.3
      )
        continue
      const x = (minX + maxX + 1) / 2,
        y = (minY + maxY + 1) / 2
      if (boxes.length >= 512) return []
      if (!boxes.some((b) => Math.hypot(x - b.x, y - b.y) < width * 0.1)) {
        const box = { x, y, w: width, h: height }
        box.emptyFrame = fullyVisible(box, w, h) && emptyFrame(pixels, gray, w, box)
        boxes.push(box)
      }
    }
  }
  return boxes
}
const median = (values) => values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)]
// A crest has a slightly larger gap than the rest of the six slots.
// Require five visible borders including the crest, interpolate the rest.
export function findRows(boxes, width) {
  const rows = []
  for (const start of boxes.toSorted((a, b) => a.x - b.x)) {
    const anchors = boxes.filter(
      (b) =>
        b.x > start.x &&
        Math.abs(b.y - start.y) < start.w * 1.25 &&
        Math.abs(b.w - start.w) < start.w * 0.2 &&
        Math.abs(b.h - start.h) < start.h * 0.2,
    )
    let best
    for (const end of anchors) {
      for (const last of [6, 5, 4]) {
        const pitch = (end.x - start.x) / (last + 0.2)
        if (pitch < start.w * 0.98 || pitch > start.w * 1.25) continue
        const dy = (end.y - start.y) / (last + 0.2)
        const points = [start]
        for (let i = 1; i <= 6; i++) {
          const x = start.x + pitch * (i + 0.2)
          const y = start.y + dy * (i + 0.2)
          points.push(anchors.find((b) => Math.hypot(b.x - x, b.y - y) < pitch * 0.16))
        }
        const seen = points.filter(Boolean)
        if (seen.length < 5 || (best && best.count >= seen.length)) continue
        const w = median(seen.map((b) => b.w)),
          h = median(seen.map((b) => b.h))
        const rect = (dx, offset, size) => ({
          x: start.x + dx * w,
          y: start.y + offset * h + (dx * w * dy) / pitch,
          w: size * w,
          h: size * h,
        })
        const slots = points.map((b, i) => b || rect(((i + 0.2) * pitch) / w, 0, 1))
        best = {
          count: seen.length,
          side: Number((start.x + slots[6].x) / 2 > width / 2),
          slots,
          hero: rect(-1.48, -1, 1.42),
          level: rect(-0.19, -1.17, 0.73),
          eternal: rect(-1.07, 0.15, 0.68),
        }
      }
    }
    if (best && !rows.some((r) => r.side === best.side && Math.abs(r.slots[0].y - start.y) < start.h))
      rows.push(best)
  }
  // A side with more than five alignments is ambiguous. Never truncate it
  // to five and use those positions to infer lanes.
  const counts = [0, 0]
  for (const row of rows) counts[row.side]++
  return rows
    .filter((r) => counts[r.side] <= 5)
    .sort((a, b) => a.side - b.side || a.slots[0].y - b.slots[0].y)
}

// Match all items, including components, before filtering the results. A
// component would otherwise be forced onto its nearest Tier 3 lookalike.
export function scan(canvas, catalog) {
  const rows = findRows(squareCandidates(canvas), canvas.width)
  if (!rows.length) return []
  const heroes = unpack(catalog.heroes),
    eternals = unpack(catalog.eternals),
    items = unpack(catalog.items)
  const read = sampler()
  return rows
    .map((row) => {
      const slots = row.slots.map((slot) => identifySlot(read, canvas, slot, items))
      // The first slot holds the crest. Missing borders can be interpolated
      // to recognize an icon, but interpolated slots have no emptyFrame.
      const inventoryComplete = slots
        .slice(1)
        .every((slot) =>
          slot.empty ? slot.emptyFrame : slot.accepted && fullyVisible(slot, canvas.width, canvas.height),
        )
      return {
        ...row,
        hero: identify(read, canvas, row.hero, heroes),
        eternal: identify(read, canvas, row.eternal, eternals),
        slots,
        inventoryComplete,
      }
    })
    .filter((row) => row.hero.accepted)
}
