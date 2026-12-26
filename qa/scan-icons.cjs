// Optional local experiment. Compare known inventory crops to the entire
// catalogue, isolating classification errors from scoreboard detection.
const { chromium } = require('playwright')
const { resolve } = require('node:path')
const items = require('../data/items.json')
const catalog = require('../data/scan-catalog.json')

async function measure() {
  if (!process.env.PRED_MEDIA) throw new Error('Set PRED_MEDIA to the local catalogue directory')
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage()
    const base = 'https://test.invalid/'
    const files = new Map(
      items.map(({ id }) => [
        `${base}${id}.webp`,
        resolve(process.env.PRED_MEDIA, 'item-icons', `${id}.webp`),
      ]),
    )
    files.set(`${base}signatures.js`, resolve(__dirname, '..', 'signatures.js'))
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url === base) return route.fulfill({ contentType: 'text/html', body: '<body></body>' })
      const path = files.get(url)
      return path ? route.fulfill({ path }) : route.abort()
    })
    await page.goto(base)
    return await page.evaluate(
      async ({ items, signatures }) => {
        const { sampler, unpack, identifySlot } = await import('/signatures.js')
        const data = unpack(signatures),
          read = sampler()
        const c = document.createElement('canvas'),
          ctx = c.getContext('2d', { willReadFrequently: true })
        const result = []
        const finished = new Set(items.filter((it) => it.tier === 'complete').map((it) => it.id))
        const sources = []
        for (const { id } of items) {
          const pic = Object.assign(new Image(), { src: `${id}.webp` })
          await pic.decode()
          sources.push(pic)
        }
        for (const [w, angle, dx, brightness, quality] of [
          [44, 2, 1, 0.85, 0.77],
          [28, 4, 1, 0.75, 0.7],
          [24, 6, 2, 0.7, 0.65],
          [28, 6, 2, 0.7, 0.65],
          [32, 6, 2, 0.7, 0.65],
          [44, 6, 2, 0.7, 0.65],
        ]) {
          c.width = w * 18
          c.height = w * Math.ceil(sources.length / 18)
          const points = sources.map((pic, i) => {
            const x = ((i % 18) + 0.5) * w,
              y = (Math.floor(i / 18) + 0.5) * w
            ctx.save()
            ctx.translate(x, y)
            ctx.fillStyle = '#192532'
            ctx.fillRect(-w / 2, -w / 2, w, w)
            ctx.filter = `brightness(${brightness})`
            ctx.rotate((angle * Math.PI) / 180)
            ctx.drawImage(pic, -0.6 * w, -0.6 * w, 1.2 * w, 1.2 * w)
            ctx.restore()
            return { x: x + dx, y: y - dx, w, h: w }
          })
          const shot = Object.assign(new Image(), { src: c.toDataURL('image/jpeg', quality) })
          await shot.decode()
          const results = items.map((it, i) => {
            const { id, accepted } = identifySlot(read, shot, points[i], data)
            return {
              expected: it.id,
              marksman: it.builds.includes('marksman'),
              complete: finished.has(it.id),
              best: id,
              checked: accepted,
              bestComplete: finished.has(id),
            }
          })
          const tier3 = results.filter((s) => s.complete)
          const marksmen = tier3.filter((s) => s.marksman)
          const correct = (rows) => rows.filter((s) => s.expected === s.best)
          const checked = (rows) => correct(rows).filter((s) => s.checked)
          result.push({
            w,
            angle,
            dx,
            brightness,
            quality,
            total: results.length,
            tier3: tier3.length,
            top: correct(tier3).length,
            checked: checked(tier3).length,
            marksmen: marksmen.length,
            marksmenTop: correct(marksmen).length,
            marksmenChecked: checked(marksmen).length,
            wrong: results
              .filter((s) => s.bestComplete && s.checked && s.expected !== s.best)
              .map((s) => `${s.expected} → ${s.best}`)
              .join(', '),
          })
        }
        return result
      },
      { items, signatures: catalog.items },
    )
  } finally {
    await browser.close()
  }
}
measure().then((rows) => console.table(rows))
