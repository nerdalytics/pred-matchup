// Run with the Playwright and Chromium versions used for the browser checks.
// Optional local inputs: PRED_EXPORT (the pinned export below) and PRED_MEDIA
// with portraits/, item-icons/ and eternal-icons/ containing <id>.webp files.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
const root = resolve(import.meta.dirname, '..')
const source =
  'https://raw.githubusercontent.com/kingoofoooo/predecessor-patch-data_1.19.1_/e7b76df2feac702127d994b39cdec662faeb5ecd/predecessor_1.19.1_complete.json'
async function download(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) })
  if (!r.ok) throw new Error(`${url} returned ${r.status}`)
  return r
}
const data = process.env.PRED_EXPORT
  ? JSON.parse(readFileSync(process.env.PRED_EXPORT, 'utf8'))
  : await (await download(source)).json()
const eternals = new Map(data.eternal_perks.map((e) => [e.displayName.toLowerCase(), e]))
const groups = { heroes: 'portraits', eternals: 'eternal-icons', items: 'item-icons' }
const images = new Map()
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  const output = {}
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.hostname !== 'test.invalid') return route.abort()
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: '<body></body>' })
    if (url.pathname === '/signatures.js') return route.fulfill({ path: resolve(root, 'signatures.js') })
    const image = images.get(url.pathname)
    if (!image) return route.abort()
    if (process.env.PRED_MEDIA)
      return route.fulfill({ path: resolve(process.env.PRED_MEDIA, url.pathname.slice(1)) })
    if (image.startsWith('./assets/')) return route.fulfill({ path: resolve(root, image) })
    const bytes = await (await download(image)).arrayBuffer()
    return route.fulfill({ contentType: 'image/webp', body: Buffer.from(bytes) })
  })
  await page.goto('https://test.invalid/')
  for (const [key, folder] of Object.entries(groups)) {
    const entries = JSON.parse(readFileSync(resolve(root, 'data', `${key}.json`), 'utf8')).map(
      ({ id, image }) => {
        const src = `/${folder}/${id}.webp`
        const eternal = key === 'eternals' ? eternals.get(id) : undefined
        if (key === 'eternals' && !eternal) throw new Error(`Missing Eternal ${id} in export`)
        images.set(src, eternal ? `https://pred.gg/assets/${eternal.icon}.webp` : image)
        return { id, src, center: eternal?.iconCenterPosition ?? [0.5, 0.5] }
      },
    )
    output[key] = await page.evaluate(
      async ({ key, entries }) => {
        const { sampler, pack } = await import('/signatures.js')
        const read = sampler(),
          result = {}
        // Items have transparent margins. The game crops an Eternal's face.
        const scale = { heroes: 1, items: 0.8, eternals: 0.5 }[key]
        for (const {
          id,
          src,
          center: [cx, cy],
        } of entries) {
          const image = Object.assign(new Image(), { src })
          await image.decode()
          const { width: w, height: h } = image
          result[id] = pack(read(image, { x: cx * w, y: cy * h, w, h }, scale))
        }
        return result
      },
      { key, entries },
    )
  }
  writeFileSync(resolve(root, 'data/scan-catalog.json'), `${JSON.stringify(output, null, 2)}\n`)
} finally {
  await browser.close()
}
