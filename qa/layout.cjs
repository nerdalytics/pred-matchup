/* Run with Node and Playwright installed. All requests are fulfilled from fixtures.
   Set PRED_MEDIA to an optional directory of local catalogue samples. */
const test = require('node:test')
const { strict: assert } = require('node:assert')
const engine = process.env.ENGINE === 'webkit' ? 'webkit' : 'chromium'
const driver = require('playwright')[engine]
const { join } = require('node:path')
const { existsSync } = require('node:fs')

const root = join(__dirname, '..')
const fixtures = new Map()
const base = 'https://test.invalid/pred-matchup/'
for (const [file, folder, ext] of [
  ['heroes','portraits','webp'], ['eternals','eternal-banners','png'], ['items','item-icons','webp']
]) {
  if (!process.env.PRED_MEDIA) break
  for (const {image,id} of require('../data/' + file + '.json')) {
    fixtures.set(image, join(process.env.PRED_MEDIA, folder, id + '.' + ext))
  }
}

test('match flow and viewport widths, no external traffic', async t => {
  const browser = await driver.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({serviceWorkers:'block'})
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', err => errors.push(err.message))
  await page.route('**/*', route => {
    const url = route.request().url()
    const file = url.startsWith(base) ? join(root, url.slice(base.length) || 'index.html') : fixtures.get(url)
    return file && existsSync(file) ? route.fulfill({path:file}) : route.abort()
  })
  const check = async (label, capture = true) => {
    await page.evaluate(() => document.fonts.ready)
    const width = page.viewportSize().width
    if (capture && process.env.SNAPSHOTS) await page.screenshot({
      path: join(process.env.SNAPSHOTS, label + '-' + width + '.png'),fullPage:true
    })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.equal(overflow, 0, label + ' at ' + width)
    assert.deepEqual(errors, [])
  }
  const button = name => page.getByRole('button',{name,exact:true})
  const go = name => button(name).click()
  const mode = value => page.getByLabel('Game mode').selectOption({label:value})
  const choose = async (id, term=id) => {
    await page.getByRole('searchbox').fill(term)
    await page.locator('[data-value="' + id + '"]').click()
  }
  await page.goto(base)
  await button('Pick Murdock').waitFor()
  for (const width of [320,375,390,430,540,650,760,860,920,1024,1280,1440]) {
    await page.setViewportSize({width,height:844})
    await check('draft',[320,390,760,1440].includes(width))
  }
  await page.setViewportSize({width:390,height:844})
  await go('Jungle')
  assert.equal(await button('Pick Khaimera').count(),1)
  await go('Your team ban 1')
  await check('picker')
  const overlaps = await page.locator('#options button').evaluateAll(nodes => {
    const first = nodes[0].getBoundingClientRect()
    const next = nodes.find(n => n.getBoundingClientRect().top > first.top + 1)
    return next && next.getBoundingClientRect().top < first.bottom - 1
  })
  assert.equal(overlaps,false)
  await choose('khaimera','khai')
  assert.equal(await button('Pick Khaimera').count(),0)
  await go('Carry')
  await go('Pick Murdock')
  await go('Enemy 1')
  await choose('faith')
  await check('counter')
  assert.match(await page.locator('[data-details]').first().innerText(),/Tainted Rounds/)
  await page.locator('[data-details="tainted-rounds"]').click()
  assert.match(await page.locator('dialog .changes').innerText(), /57 → 92/)
  await go('Add to your build')
  assert.match(await page.locator('.recent').innerText(), /120% → 150%/)
  assert.equal(await button('Item 1 · Tainted Rounds').count(),1)
  await go('Enemy 1 · Faith · 0 items')
  await page.locator('[data-slot=eternal]').click()
  await choose('krix')
  await page.locator('[data-slot=crest]').click()
  await choose('abyssal-dart','dart')
  await go('Item 1')
  await check('item-picker')
  await choose('stonewall')
  await page.reload()
  await button('Item 1 · Stonewall').waitFor()
  assert.match(await page.locator('.equipment').innerText(),/Krix/)
  assert.match(await page.locator('.equipment').innerText(),/Abyssal Dart/)
  for (const width of [390,320,430,768,1280]) {
    await page.setViewportSize({width,height:844})
    await check('game',[390,1280].includes(width))
  }
  await go('Stats & abilities')
  assert.equal(await page.locator('[data-stat=health] td').last().textContent(), '930')
  await page.getByLabel('Hero level').selectOption({label:'10'})
  await page.reload()
  await page.locator('[data-ability=ultimate]').waitFor()
  assert.equal(await page.getByLabel('Hero level').inputValue(), '10')
  await go('You')
  assert.equal(await page.getByLabel('Hero level').inputValue(), '1')
  await go('Browse heroes')
  await choose('khaimera','khai') // A ranked ban must still be browsable.
  assert.equal(await page.locator('.portrait h2').textContent(), 'Khaimera')
  await go('Browse heroes')
  await choose('murdock')
  assert.deepEqual(await page.locator('.skill small').allTextContents(),
    ['Primary','Secondary','Alternative','Ultimate','Basic attack','Passive'])
  assert.equal(await page.locator('[data-ability=alternative] h3').textContent(), 'Buckshot')
  await page.getByLabel('Hero level').selectOption({label:'10'})
  await go('Item 1')
  await choose('tainted-rounds','taint round')
  const power = page.locator('[data-stat=physicalPower] td').last()
  assert.equal(await power.textContent(), '122.6')
  await go('Item 1 · Tainted Rounds')
  await page.getByRole('searchbox').fill('demolisher')
  const swap = page.locator('[data-value=demolisher] .changes')
  assert.match(await swap.innerText(), /−30%/)
  assert.match(await swap.innerText(), /122.6 → 132.6/)
  assert.doesNotMatch(await swap.innerText(), /Crit chance/)
  assert.equal(await power.textContent(), '122.6')
  await swap.click()
  assert.equal(await power.textContent(), '132.6')
  assert.equal(await page.locator('tr.changed').count(), 2)
  for (const width of [320,375,390,430,540,650,760,860,920,1024,1280,1440]) {
    await page.setViewportSize({width,height:844})
    await check('heroes',[320,390,1440].includes(width))
  }
  await go('In game')
  await go('Your build')
  await go('Item 1 · Tainted Rounds')
  assert.match(await page.locator('.removal').innerText(), /92 → 57/)
  await go('Remove')
  assert.equal(await button('Item 1').count(),1)
  await go('Draft')
  await mode('Standard')
  await go('Switch mode')
  assert.equal(await page.locator('.ban').count(),0)
  await go('Enemy 2')
  await choose('murdock')
  await mode('Ranked')
  await go('Back to match')
  assert.equal(await page.getByLabel('Game mode').inputValue(),'Standard')
  await go('Reset match')
  await page.getByRole('dialog').getByRole('button',{name:'Reset match'}).click()
  assert.equal(await page.locator('.picked').count(),0)
  await check('reset',false)
})
