const size = 12
const inset = 0.84
// Mean-centered RGB retains edges and color differences when monitor brightness shifts.
function sample(ctx, source, { x, y, w, h }, zoom) {
  const d = zoom * inset
  ctx.fillStyle = '#11151a'
  ctx.fillRect(0, 0, size, size)
  ctx.drawImage(source, x - (w * d) / 2, y - (h * d) / 2, w * d, h * d, 0, 0, size, size)
  const pixels = ctx.getImageData(0, 0, size, size).data
  const data = new Float32Array(size * size * 3)
  const means = [0, 0, 0]
  for (let i = 0; i < pixels.length; i += 4) for (let k = 0; k < 3; k++) means[k] += pixels[i + k]
  let sum = 0
  for (let i = 0, j = 0; i < pixels.length; i += 4)
    for (let k = 0; k < 3; k++) {
      const v = pixels[i + k] - means[k] / (size * size)
      data[j++] = v
      sum += v * v
    }
  const norm = Math.sqrt(sum) || 1
  for (let i = 0; i < data.length; i++) data[i] /= norm
  return { data, rms: norm / Math.sqrt(data.length) }
}
export function sampler() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.imageSmoothingQuality = 'high'
  return (image, box, zoom = 1) => sample(ctx, image, box, zoom)
}
export function pack(ref) {
  const scale = 126 / Math.max(...Array.from(ref.data, Math.abs))
  const bytes = Int8Array.from(ref.data, (x) => Math.round(x * scale))
  return btoa(String.fromCharCode(...new Uint8Array(bytes.buffer)))
}
export function unpack(pool) {
  return Object.entries(pool).map(([id, value]) => {
    const data = Float32Array.from(atob(value), (v) => (v.charCodeAt(0) << 24) >> 24)
    const norm = Math.hypot(...data)
    return { id, data: data.map((v) => v / norm) }
  })
}
function correlate(a, b) {
  let v = 0
  for (let i = 0; i < a.length; i++) v += a[i] * b[i]
  return v
}
export function identify(read, source, box, pool, scales = [1, 0.74, 0.87, 1.05]) {
  const query = read(source, box, scales[0])
  if (query.rms < 10) return { ...box, empty: true, accepted: false, candidates: [] }
  const samples = scales.map((zoom, i) => (i === 0 ? query : read(source, box, zoom)))
  const candidates = pool
    .map(({ id, data }) => {
      const score = Math.max(...samples.map((s) => correlate(s.data, data)))
      return { id, score, data }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
  // Off-axis photos shift the smaller icon centers a few pixels. Only retry
  // ambiguous crops against the leading candidates.
  if (candidates[0].score < 0.76 || candidates[0].score - candidates[1].score < 0.1) {
    for (const dx of [-0.055, 0, 0.055])
      for (const dy of [-0.055, 0, 0.055]) {
        if (!dx && !dy) continue
        const shifted = { ...box, x: box.x + dx * box.w, y: box.y + dy * box.h }
        for (const zoom of scales) {
          const patch = read(source, shifted, zoom)
          for (const c of candidates) c.score = Math.max(c.score, correlate(c.data, patch.data))
        }
      }
    candidates.sort((a, b) => b.score - a.score)
  }
  const { id, score } = candidates[0]
  const margin = score - candidates[1].score
  if (score < 0.5) return { ...box, accepted: false, candidates: [] }
  const accepted = score >= 0.65 && margin >= 0.08
  return {
    ...box,
    id,
    score,
    margin,
    candidates: candidates.slice(0, 3).map(({ id, score }) => ({ id, score })),
    accepted,
    empty: false,
  }
}

// A two-pixel shift can move a small sword onto the wrong outline. Keep
// tiny inventory icons for manual review and ask for a wider lead on small ones.
const strong = (match) => match.score >= 0.76 && match.margin >= 0.12

export function identifySlot(read, source, box, pool) {
  const match = identify(read, source, box, pool)
  const size = Math.min(box.w, box.h)
  if (size < 28 || (size < 36 && !strong(match))) match.accepted = false
  // The inset can cut off distinctive edges. Only promote an uncertain
  // suggestion when an independent full-frame comparison agrees strongly.
  if (size >= 28 && match.id && !match.accepted) {
    const full = identify(read, source, box, pool, [1 / inset])
    if (full.id === match.id && strong(full)) return full
  }
  return match
}
