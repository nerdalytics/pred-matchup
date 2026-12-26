// Look near the position inferred from the crest. A tooltip or other blue object
// must not pass as a badge unless most of its rim has contrast on both sides.
const angles = Array.from({ length: 32 }, (_, i) => [
  Math.cos((i * Math.PI) / 16),
  Math.sin((i * Math.PI) / 16),
])
function findRing(blue, center, radius) {
  let best = null,
    quality = 0
  const offset = Math.round(radius * 0.4)
  const step = Math.max(1, Math.floor(radius / 15))
  for (let dy = -offset; dy <= offset; dy += step)
    for (let dx = -offset; dx <= offset; dx += step)
      for (let r = Math.round(0.8 * radius); r <= 1.2 * radius; r += step) {
        let contrast = 0,
          matched = 0
        const x = center + dx,
          y = center + dy
        for (const [u, v] of angles) {
          const sample = (k) => blue(x + u * r * k, y + v * r * k)
          const delta = sample(1) - Math.max(sample(0.79), sample(1.23))
          if (delta > 25) matched++
          contrast += Math.min(90, Math.max(0, delta))
        }
        if (contrast > quality && matched >= 23) {
          quality = contrast
          best = { x, y, r }
        }
      }
  return best
}

// Crop to ink and bilinearly sample a common 20 × 16 grid. Preserve the
// aspect ratio separately so a single digit cannot stretch into a pair.
function glyph(w, h, at) {
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (at(x, y) < 0.4) continue
      x0 = Math.min(x, x0)
      y0 = Math.min(y, y0)
      x1 = Math.max(x, x1)
      y1 = Math.max(y, y1)
    }
  if (x1 < 0) return null
  const width = x1 - x0 + 1,
    height = y1 - y0 + 1,
    vector = []
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 20; j++) {
      const sx = ((j + 0.5) / 20) * width - 0.5,
        sy = ((i + 0.5) / 16) * height - 0.5
      const ix = Math.floor(sx),
        iy = Math.floor(sy)
      const fx = sx - ix,
        fy = sy - iy
      const a = (p, q) => at(x0 + ix + p, y0 + iy + q)
      vector.push(((1 - fx) * a(0, 0) + fx * a(1, 0)) * (1 - fy) + ((1 - fx) * a(0, 1) + fx * a(1, 1)) * fy)
    }
  return { aspect: width / height, height, vector }
}

// Hand-drawn digit masks, one binary number per scanline from top to bottom.
// The same templates work offline across browsers regardless of installed fonts.
const digits = [
  [120, 252, 462, 903, 903, 903, 903, 903, 903, 462, 252, 120], // 0
  [7, 15, 63, 55, 7, 7, 7, 7, 7, 7, 7, 7], // 1
  [252, 510, 143, 7, 7, 14, 28, 56, 112, 224, 511, 511], // 2
  [252, 510, 143, 7, 15, 126, 126, 7, 7, 15, 510, 252], // 3
  [28, 60, 124, 124, 220, 412, 412, 1023, 1023, 28, 28, 28], // 4
  [255, 255, 224, 224, 252, 510, 7, 7, 7, 15, 510, 252], // 5
  [62, 126, 224, 224, 510, 487, 455, 455, 455, 231, 126, 60], // 6
  [511, 511, 7, 14, 14, 28, 28, 56, 56, 112, 112, 112], // 7
  [124, 254, 455, 455, 238, 124, 254, 463, 455, 455, 254, 124], // 8
  [120, 254, 455, 455, 455, 455, 254, 126, 14, 28, 252, 248], // 9
]
const templates = Array.from({ length: 18 }, (_, i) => {
  const level = i + 1
  const digit = digits[level % 10]
  // Leave three blank pixels between the leading 1 and the unit digit.
  const shift = 3 + (32 - Math.clz32(Math.max(...digit)))
  const rows = digit.map((bits, y) => (level < 10 ? bits : (digits[1][y] << shift) | bits))
  return { ...glyph(19, 12, (x, y) => (rows[y] >> (18 - x)) & 1), level }
})

// Read a square around the inferred badge, allowing the ring center to vary.
export function readLevel(canvas, box) {
  const radius = (box.w + box.h) / 4
  if (!(radius >= 10 && radius <= 72)) return null
  const center = Math.ceil(radius * 2)
  const { data, width } = canvas
    .getContext('2d')
    .getImageData(Math.round(box.x) - center, Math.round(box.y) - center, center * 2, center * 2)
  // JPEG color subsampling blurs the tiny counters inside 6, 8 and 9.
  // Require blue ink but retain the sharper brightness information.
  const blue = (x, y) => {
    const i = 4 * (Math.floor(y) * width + Math.floor(x))
    const b = data[i + 2],
      g = data[i + 1]
    return Math.max(0, Math.min(2 * (b - data[i]), 3 * (b - g), 0.6 * g + 0.4 * b - 42))
  }
  const ring = findRing(blue, center, radius)
  if (!ring) return null
  const w = Math.round(ring.r * 0.65),
    h = Math.round(ring.r * 0.48)
  const at = (a, b) => blue(ring.x - w + a, ring.y - h + b)
  let peak = 0
  for (let j = 0; j < h * 2; j++) for (let i = 0; i < w * 2; i++) peak = Math.max(peak, at(i, j))
  if (peak < 55) return null
  const sample = glyph(w * 2, h * 2, (a, b) => Math.max(0, Math.min(1, (at(a, b) / peak - 0.32) / 0.5)))
  if (!sample || sample.height < ring.r * 0.45 || sample.height > ring.r * 0.94) return null
  const candidates = templates
    .map(({ level, aspect, vector }) => {
      const distance = vector.reduce((sum, z, i) => sum + (z - sample.vector[i]) ** 2, 0) / vector.length
      return { level, distance: distance + 0.22 * Math.log(aspect / sample.aspect) ** 2 }
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 3)
  const { level, distance } = candidates[0]
  const margin = candidates[1].distance - distance
  // Both cutoffs are heuristic. Return no guess on a poor fit or near tie.
  if (distance > 0.13 || margin < 0.015) return null
  return { level, distance, margin, candidates }
}
