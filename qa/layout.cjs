/* Run with Node and Playwright installed. All requests are fulfilled from fixtures.
   Set PRED_SITE_ROOT to the staged Pages directory and PRED_MEDIA to an
   optional directory of local catalogue samples. */
const test = require('node:test')
const { strict: assert } = require('node:assert')
const engine = process.env.ENGINE === 'webkit' ? 'webkit' : 'chromium'
const driver = require('playwright')[engine]
const { join, resolve } = require('node:path')
const { existsSync } = require('node:fs')

const root = resolve(process.env.PRED_SITE_ROOT || join(__dirname, '..'))
const fixtures = new Map()
const base = 'https://test.invalid/pred-matchup/'
for (const [file, folder, ext] of [
  ['heroes','portraits','webp'], ['eternals','eternal-banners','png'], ['items','item-icons','webp']
]) {
  if (!process.env.PRED_MEDIA) break
  for (const {image,id} of require(join(root, 'data', `${file}.json`))) {
    fixtures.set(image, join(process.env.PRED_MEDIA, folder, `${id}.${ext}`))
  }
}

// Context routes cover module worker requests too. Separate contexts ensure
// that opening a shared URL cannot silently rely on the sender's local storage.
async function fixturePage(browser,errors,options={}) {
  const context = await browser.newContext({serviceWorkers:'block',...options})
  context.setDefaultTimeout(10000)
  await context.route('**/*', route => {
    const url = route.request().url()
    // WebKit intercepts the local object URL used to decode a selected file.
    // Let the browser resolve only blobs created by this fixture origin.
    if (url.startsWith(`blob:${new URL(base).origin}/`)) return route.continue()
    const file = url.startsWith(base) ? join(root, url.slice(base.length).split(/[?#]/)[0] || 'index.html') : fixtures.get(url)
    return file && existsSync(file) ? route.fulfill({path:file}) : route.abort()
  })
  const page = await context.newPage()
  page.on('pageerror', err => errors.push(err.message))
  return page
}

test('match flow and viewport widths, no external traffic', async t => {
  const browser = await driver.launch()
  t.after(() => browser.close())
  const errors = []
  const page = await fixturePage(browser,errors)
  const check = async (label, capture = true) => {
    await page.evaluate(() => document.fonts.ready)
    const width = page.viewportSize().width
    if (capture && process.env.SNAPSHOTS) await page.screenshot({
      path: join(process.env.SNAPSHOTS, `${label}-${width}.png`),fullPage:true
    })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.equal(overflow, 0, `${label} at ${width}`)
    assert.equal(await page.locator('select').count(),0,`Native select in ${label}`)
    assert.deepEqual(errors, [])
  }
  const button = name => page.getByRole('button',{name,exact:true})
  const go = name => button(name).click()
  const value = name => button(name).getAttribute('value')
  const sheet = page.locator('dialog.choice-sheet[open]')
  const setOption = async (label,id) => {
    await go(label)
    await sheet.locator(`[data-option="${id}"]`).click()
    await sheet.waitFor({state:'hidden'})
  }
  const mode = id => setOption('Game mode',id)
  const checkFilters = async (tier='Tier 3',order='fit',bonus='',build='',query='') => {
    if (await page.locator('#dialog [data-quick-filter][aria-expanded=false]').count()) await go('Filters')
    const active = page.locator('#dialog [data-filter][aria-pressed=true]')
    assert.equal(await active.getAttribute('data-filter'),tier)
    assert.equal(await value('Sort items'),order)
    assert.equal(await value('Filter items by stat or effect'),bonus)
    assert.equal(await value('Class for items'),build)
    assert.equal(await page.getByRole('searchbox').inputValue(),query)
  }
  const choose = async (id, term=id) => {
    await page.getByRole('searchbox').fill(term)
    await page.locator(`[data-value="${id}"]`).click()
  }
  // This long scenario needs specific starters even as the live rankings change.
  // Exercise the unavailable-data fallback. The Ranked scenario supplies rates.
  await page.route(`${base}data/ranked-form.json*`,route=>route.fulfill({status:503,body:''}))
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
  const draftOption = (key,id) => page.locator(`[data-choice="${key}"][value="${id}"]`)
  const activeAugment = () => page.locator('[data-choice=augment][aria-pressed=true]').getAttribute('value')
  const draftChoices = async (eternal,first,second,augment) => {
    await page.locator('[data-choice=eternal]').click()
    await choose(eternal)
    for (const [key,id] of Object.entries({first,second,augment})) {
      const option = draftOption(key,id)
      await option.click()
      assert.equal(await option.getAttribute('aria-pressed'),'true')
    }
    assert.equal(await page.locator('.progress').innerText(),'Ready')
  }
  await draftChoices('demiurge','construct','memory-leak','martial-law')
  await page.locator('[data-choice=eternal]').click()
  await go('Remove')
  assert.equal(await page.locator('[data-choice=first], [data-choice=second]').count(),0)
  assert.equal(await activeAugment(),'martial-law')
  await draftOption('augment','martial-law').click()
  assert.equal(await page.locator('.progress').innerText(),'0/4')
  await go('Enemy 1')
  await choose('faith')
  assert.match(await page.locator('.suggest:has([data-details]) h2').innerText(),/Faith/i)
  await page.locator('[data-setup="0"]').click()
  await check('counter')
  assert.match(await page.locator('[data-details]').first().innerText(),/Tainted Rounds/)
  await page.locator('[data-details="tainted-rounds"]').click()
  assert.match(await page.locator('#dialog .changes').innerText(), /57 → 92/)
  await go('Add to your build')
  assert.match(await page.locator('.recent').innerText(), /120% → 150%/)
  assert.equal(await button('Item 1 · Tainted Rounds').count(),1)
  await go('Enemy 1 · Faith · 0 items')
  await page.locator('[data-slot=eternal]').click()
  await choose('krix')
  await page.locator('[data-slot=crest]').click()
  await choose('abyssal-dart','dart')
  await go('Item 1')
  await checkFilters()
  const visibleItems = () => page.locator('#options [data-value]').evaluateAll(nodes=>nodes.map(n=>n.dataset.value))
  const tier3 = await visibleItems()
  assert.ok(tier3.includes('stonewall') && !tier3.includes('tunic') && !tier3.includes('alchemical-rod'))
  await go('Tier 1')
  const tier1 = await visibleItems()
  assert.ok(tier1.includes('tunic') && !tier1.includes('stonewall') && !tier1.includes('alchemical-rod'))
  await go('Tier 2')
  const tier2 = await visibleItems()
  assert.ok(tier2.includes('alchemical-rod') && !tier2.includes('stonewall') && !tier2.includes('tunic'))
  await page.getByRole('searchbox').fill('rod')
  await go('Done')
  await go('Item 1')
  await checkFilters('Tier 2','fit','','','rod')
  await page.getByRole('searchbox').fill('')
  await go('Evolved')
  assert.ok((await visibleItems()).includes('alternata'))
  await go('All')
  const allItems = await visibleItems()
  assert.ok(['tunic','alchemical-rod','stonewall','alternata'].every(id=>allItems.includes(id)))
  await page.locator('[data-clear-shop=item]').click()
  await checkFilters()
  await go('Sort items')
  assert.equal(await sheet.locator('[aria-pressed=true]').getAttribute('data-option'),'fit')
  await check('sort-items')
  await sheet.getByRole('button',{name:'Cancel'}).click()
  await checkFilters()
  await setOption('Sort items','az')
  const names = await page.locator('#options [data-value]').evaluateAll(nodes=>nodes.map(n=>n.title))
  assert.equal(names.length,tier3.length)
  assert.deepEqual(names,names.toSorted((a,b)=>a.localeCompare(b,'en',{sensitivity:'base'})))
  await setOption('Sort items','fit')
  assert.deepEqual(await visibleItems(),tier3)
  await go('Filter items by stat or effect')
  await check('filter-sheet')
  await page.keyboard.press('Escape')
  await sheet.waitFor({state:'hidden'})
  await checkFilters()
  await setOption('Sort items','high')
  await setOption('Filter items by stat or effect','health')
  await setOption('Class for items','tank')
  assert.equal(await page.locator('[data-value=plasma-blade]').count(),0)
  assert.equal(await page.locator('[data-value=stonewall]').count(),1)
  for (const width of [320,390]) {
    await page.setViewportSize({width,height:844})
    await check('item-picker')
    assert.ok(await page.locator('#options').evaluate(el=>el.clientWidth>=el.scrollWidth))
  }
  await choose('stonewall')
  assert.equal(await button('Slot 2 · Empty').getAttribute('aria-pressed'),'true')
  await page.reload()
  await button('Item 1 · Stonewall').waitFor()
  assert.match(await page.locator('.equipment').innerText(),/Krix/)
  assert.match(await page.locator('.equipment').innerText(),/Abyssal Dart/)
  await go('Item 2')
  await checkFilters('Tier 3','high','health','tank')
  await go('Done')
  await go('Your build')
  await go('Item 2')
  await checkFilters()
  await go('Done')
  await go('Enemy 1 · Faith · 1 item')
  for (const width of [390,320,430,768,1280]) {
    await page.setViewportSize({width,height:844})
    await check('game',[390,1280].includes(width))
  }
  await go('Stats & abilities')
  assert.equal(await page.locator('[data-stat=health] td').last().textContent(), '930')
  await setOption('Hero level','10')
  await page.reload()
  await page.locator('[data-ability=ultimate]').waitFor()
  assert.equal(await value('Hero level'), '10')
  await go('You')
  assert.equal(await value('Hero level'), '1')
  await go('Browse heroes')
  await choose('khaimera','khai') // A ranked ban must still be browsable.
  assert.equal(await page.locator('.portrait h2').textContent(), 'Khaimera')
  await go('Browse heroes')
  await choose('murdock')
  assert.deepEqual(await page.locator('.skill small').allTextContents(),
    ['Primary','Secondary','Alternate','Ultimate','Basic attack','Passive'])
  assert.equal(await page.locator('[data-ability=alternative] h3').textContent(), 'Buckshot')
  await setOption('Hero level','10')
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
  assert.equal(await page.locator('tr.changed').count(), 3)
  assert.equal(await page.locator('tr.changed[data-stat=attackRate]').count(),1)
  for (const width of [320,375,390,430,540,650,760,860,920,1024,1280,1440]) {
    await page.setViewportSize({width,height:844})
    await check('heroes',[320,390,1440].includes(width))
  }
  await go('In game')
  assert.equal(await button('Your build').count(),0)
  await go('Item 1 · Tainted Rounds')
  await go('Details')
  assert.match(await page.locator('.removal').innerText(), /92 → 57/)
  await go('Remove')
  assert.equal(await button('Item 1').count(),1)
  await go('Draft')
  await mode('Standard')
  await go('Switch mode')
  assert.equal(await page.locator('.ban').count(),0)
  await go('In game')
  await go('Enemy 1 · Faith · 1 item')
  await go('Item 2')
  await checkFilters()
  await go('Done')
  await go('Draft')
  await go('Enemy 2')
  await choose('murdock')
  await mode('Ranked')
  await go('Back to match')
  assert.equal(await value('Game mode'),'Standard')
  await go('Reset match')
  await page.getByRole('dialog').getByRole('button',{name:'Reset match'}).click()
  assert.equal(await page.locator('.picked').count(),0)
  await check('reset',false)

  await page.setViewportSize({width:390,height:844})
  await go('Heroes')
  await go('Browse heroes')
  await choose('kira')
  const dusk = page.locator('[data-ability=primary] .equation > div > b')
  assert.deepEqual(await dusk.allTextContents(), ['45','7'])
  await setOption('Dusk rank','5')
  assert.deepEqual(await dusk.allTextContents(), ['125','15'])
  assert.equal(await page.locator('#movement h2').textContent(),'Movement & Blink')
  const dash=page.locator('#movement [data-movement="Dash range"] b')
  assert.equal(await dash.innerText(),'475 units')
  await setOption('Shadow Glide rank','5')
  assert.equal(await dash.innerText(),'675 units')
  assert.match(await page.locator('[data-ability=secondary]').innerText(),/675 units/)
  await go('Browse heroes')
  await choose('grux')
  assert.match(await page.locator('[data-stat=basicAttackTime]').innerText(),/1\.1s/)
  assert.match(await page.locator('#movement').innerText(),/700 units/)
  const blink=page.locator('#movement [data-movement="Blink cooldown"] b')
  assert.equal(await blink.innerText(),'300s')
  await page.locator('.loadout > summary').click()
  await draftOption('augment','chieftains-blink').click()
  assert.equal(await blink.innerText(),'195s')
  await go('Patch history')
  await page.locator('.revision').first().waitFor()
  await page.getByLabel('Search patch history').fill('bat 1.11.2')
  assert.match(await page.locator('.history').innerText(),/1\.2 → 1\.1/)
  await go('Close')
  await setOption('Double Pain rank','5')
  await page.getByLabel('Own health %').fill('50')
  await page.getByLabel('Own health %').press('Tab')
  const heal = page.locator('[data-ability=alternative] [data-output=heal] b')
  assert.equal(await heal.textContent(),'60.75')
  await go('Item 1')
  await page.getByRole('searchbox').fill('stonewall')
  assert.match(await page.locator('[data-value=stonewall] .skill-changes').innerText(),/\+24\.75/)
  await page.locator('[data-value=stonewall]').click()
  assert.equal(await heal.textContent(),'85.5')
  await page.reload()
  assert.equal(await heal.textContent(),'85.5')
  await go('Patch history')
  await page.locator('.revision').first().waitFor()
  await setOption('Ability filter','alternative')
  await page.getByLabel('Search patch history').fill('missing 1.14.4')
  assert.equal(await page.locator('.revision').count(),1)
  assert.match(await page.locator('.revision').innerText(),/11.5%\/14%/)
  await check('history')
  await go('Close')
  await go('Clear items')
  await go('Browse heroes')
  await choose('murdock')
  await go('Item 1')
  await page.getByRole('searchbox').fill('plasma blade')
  const blade = page.locator('[data-value=plasma-blade]')
  assert.match(await blade.innerText(),/Static Trap\s+\+89/i)
  assert.match(await blade.innerText(),/Long Arm of the Law\s+\+87/i)
  await blade.click()
  await page.locator('#by-stat summary').click()
  assert.match(await page.locator('.ratios').innerText(),/120%/)
  for (const width of [320,390,1440]) {
    await page.setViewportSize({width,height:844})
    await check('scaling')
  }
  await page.setViewportSize({width:390,height:844})
  await go('Draft')
  await go('All heroes')
  for (const id of ['iggy-scorch','yurei']) {
    await page.getByRole('searchbox').fill(id==='yurei'?'yurei':'iggy')
    const portrait=page.locator(`[data-value="${id}"] img`)
    await portrait.scrollIntoViewIfNeeded()
    assert.equal(await portrait.evaluate(async img=>{await img.decode(); return img.naturalWidth}),128)
  }
  await choose('wraith')
  await draftChoices('krix','bulk','cannibalism','mystic-marksman')
  await go('Enemy 1')
  await choose('zarus')
  await draftChoices('krix','bulk','cannibalism','the-ascended')
  await check('draft-choices')
  await page.reload()
  assert.equal(await activeAugment(),'the-ascended')
  await page.locator('[data-setup="0"]').click()
  assert.equal(await activeAugment(),'mystic-marksman')
  await go('Heroes')
  assert.equal(await page.locator('[data-target-max]').innerText(),'712.08 HP')
  await page.locator('[data-member="5"]').click()
  await page.locator('.conditions summary').click()
  const minutes=page.getByLabel('Completed minutes')
  await minutes.fill('12')
  await minutes.press('Tab')
  await go('Item 1')
  await choose('stonewall')
  await go('You')
  assert.equal(await page.locator('[data-target-max]').innerText(),'1057.8 HP')
  assert.match(await page.locator('[data-ability=primary]').innerText(),/58.18/)
  assert.equal(await page.locator('[data-scenario=targetMax]').count(),0)
  await go('Item 1')
  await page.getByRole('searchbox').fill('plasma blade')
  assert.match(await blade.innerText(),/Mark detonation\s+\+7\.14/i)
  await blade.click()
  assert.match(await page.locator('[data-ability=primary]').innerText(),/65\.32/)
  await page.locator('[data-peak]').check()
  assert.match(await page.locator('.target-line').innerText(),/Lv 18/)
  await setOption('Ability target','manual')
  assert.equal(await page.locator('[data-scenario=targetMax]').count(),1)
  await setOption('Ability target','max')
  await page.locator('.opponents summary').click()
  await page.locator('.loadout > summary').click()
  for (const width of [320,375,390,430,768,1280]) {
    await page.setViewportSize({width,height:844})
    await check('opponents',[320,390,1280].includes(width))
  }
  await go('Draft')
  await go('Reset match')
  await page.getByRole('dialog').getByRole('button',{name:'Reset match'}).click()
  await page.setViewportSize({width:390,height:844})
  await go('Pick Murdock')
  await go('Enemy 1')
  await choose('faith')
  await go('In game')
  await go('Item 1')
  await go('Tier 1')
  await choose('tunic')
  assert.equal(await button('Slot 2 · Empty').getAttribute('aria-pressed'),'true')
  await checkFilters('Tier 1')
  await choose('tunic')
  await go('Slot 1 · Tunic')
  await go('Tier 2')
  await page.getByRole('searchbox').fill('steel mail')
  await go('Details')
  await checkFilters('Tier 2','fit','','','steel mail')
  const mail = page.locator('[data-recipe="steel-mail"]')
  await mail.locator('summary').click()
  const assemble = mail.locator('[data-assemble="steel-mail"]')
  assert.match(await assemble.innerText(),/300 gold/)
  assert.equal(await mail.locator('.change .gain').innerText(),'+10')
  await check('recipe')
  await assemble.click()
  assert.equal(await button('Item 1 · Steel Mail').count(),1)
  assert.equal(await button('Item 2').count(),1)
  assert.equal(await page.locator('.recent .change .gain').innerText(),'+10')
  await go('Item 1 · Steel Mail')
  await go('Details')
  await page.locator('[data-clear-shop=item]').click()
  await go('Remove')
  async function fillSlots(ids) {
    await go('Item 1')
    for (const [i,id] of ids.entries()) {
      assert.equal(await button(`Slot ${i+1} · Empty`).getAttribute('aria-pressed'),'true')
      await choose(id,id.replaceAll('-',' '))
    }
    assert.equal(await page.locator('[data-quick-slot][aria-pressed=true]').count(),0)
    await go('Done')
  }
  await fillSlots(['sky-splitter','lightning-hawk','vanquisher','demolisher','imperator','dust-devil'])
  await go('Enemy 1 · Faith · 0 items')
  await fillSlots(['fire-blossom','fist-of-razuul','tainted-guard','raiment-of-renewal','giants-ring','stonewall'])
  assert.match(await page.locator('.suggest:has([data-details]) h2').innerText(),/Faith/i)
  await go('Your build')
  const swapCard=page.locator('[data-details=tainted-rounds]')
  assert.match(await swapCard.innerText(),/Replace #6 · Dust Devil/)
  await swapCard.click()
  assert.equal(await page.locator('.preferred[open] [data-buy="5"]').count(),1)
  assert.equal(await page.locator('.swap-option').count(),6)
  assert.match(await page.locator('#dialog').innerText(),/Lose physical penetration/)
  for (const width of [320,390,1280]) {
    await page.setViewportSize({width,height:844})
    await check('full-build')
    assert.ok(await page.locator('#dialog').evaluate(el=>el.clientWidth>=el.scrollWidth))
  }
  await go('Replace Dust Devil')
  await page.reload()
  await button('Item 6 · Tainted Rounds').waitFor()
  assert.equal(await button('Item 4 · Demolisher').count(),1)
  assert.equal(await button('Enemy 1 · Faith · 6 items').count(),1)
  assert.equal(await swapCard.count(),0)
  await check('swap-saved')
  await page.goto(`${base}patches.html?hero=murdock`)
  await page.locator('#results article').first().waitFor()
  assert.match(await page.locator('#results').innerText(),/Murdock/i)
  assert.equal(await page.locator('#results article').first().locator('a').count(),2)
  for(const width of [320,390,1280]){
    await page.setViewportSize({width,height:844})
    await check('patch-conflicts')
  }
  await page.locator('[data-view=articles]').click()
  await page.locator('#query').fill('0.4.3')
  await page.locator('#results [data-numbers]').first().click()
  await page.locator('#results article').first().waitFor()
  assert.match(await page.locator('#results').innerText(),/0\.4\.3/)
  await page.setViewportSize({width:320,height:844})
  await check('patch-evidence')
  await page.locator('[data-view=changes]').click()
  await page.locator('#query').fill('Muriel 0.4.4')
  assert.match(await page.locator('#results').innerText(),/330.*→.*300/)
  await page.locator('#query').fill('Phase 0.12.2 BAT')
  await setOption('Filter results','Community')
  assert.equal(await value('Filter results'),'Community')
  assert.match(await page.locator('#results').innerText(),/Value from Wiki.gg/)
  await check('patch-changes')
})

// Playwright's touchscreen API supports taps only. Chromium exposes touch
// sequences that exercise pointer cancellation and native scrolling too.
async function touchSwipe(page) {
  const client=await page.context().newCDPSession(page)
  const send=(type,points)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points})
  return async (a,b,abort=false)=>{
    await send('touchStart',[a])
    for(let i=1;i<=5;i++)
      await send('touchMove',[{x:a.x+(b.x-a.x)*i/5,y:a.y+(b.y-a.y)*i/5}])
    await send(abort?'touchCancel':'touchEnd',[])
  }
}

async function midpoint(field) {
  const rect=await field.boundingBox()
  return {x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+rect.height/2)}
}

test('default controls match Greystone’s skills and keep the selected layout on mobile',async t=>{
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{hasTouch:true,isMobile:true,viewport:{width:353,height:768}})
  await page.goto(`${base}#heroes/greystone`)
  const sheet=page.locator('#dialog .controls-sheet')
  const kit=page.locator('#abilities')
  const expected={
    primary:{name:'Make Way',ps:'L1',xbox:'LB',pc:'Q'},
    secondary:{name:'Sacred Oath',ps:'L2',xbox:'LT',pc:'E'},
    alternative:{name:'Assault The Gates',ps:'R1',xbox:'RB',pc:'RMB'},
    ultimate:{name:'Stone Forged Soul',ps:'L1 + R1',xbox:'LB + RB',pc:'R'},
    basic:{name:'Lightbringer',ps:'R2',xbox:'RT',pc:'LMB'},
    passive:{name:'Stoicism',ps:null,xbox:null,pc:null},
    blink:{name:'Blink',ps:'Triangle',xbox:'Y',pc:'4'}
  }
  const check=async (panel,layout)=>{
    await panel.locator(`[data-layout="${layout}"][aria-pressed=true]`).waitFor()
    assert.equal(await panel.locator('[data-mouse-keys]').isVisible(),layout==='pc')
    const rows=panel===kit?'[data-ability]':'[data-control-row]'
    const controls=await panel.locator(rows).evaluateAll(nodes=>Object.fromEntries(nodes.map(el=>{
      const slot=el.dataset.ability||el.dataset.controlRow
      const key=el.querySelector('kbd')
      return [slot,{text:el.textContent,binding:key?.dataset.binding,key:key?.querySelector('svg')?.getAttribute('aria-label')??key?.textContent??null,shown:!!key?.offsetWidth}]
    })))
    for (const [slot,row] of Object.entries(expected)) {
      if (panel===kit && slot==='blink') continue
      assert.ok(controls[slot]?.text.includes(row.name),slot)
      assert.equal(controls[slot].key,row[layout],`${layout} ${slot}`)
      if (row[layout]) {
        assert.equal(controls[slot].binding,slot)
        assert.ok(controls[slot].shown,slot)
      }
    }
    if(panel===sheet){
      const buttons=await panel.locator('.ps-face:visible').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('aria-label')))
      assert.deepEqual(buttons,layout==='ps'?['Triangle','Square','Circle','Cross']:[])
    }
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth))
  }
  await page.locator('button[data-do=controls]').tap()
  await check(sheet,'ps')
  if(process.env.SNAPSHOTS) await page.screenshot({path:join(process.env.SNAPSHOTS,'controls-353.png')})
  await page.setViewportSize({width:780,height:360})
  for(const id of ['ps','xbox','pc']){
    if(id!=='ps') await sheet.locator(`[data-layout="${id}"]`).tap()
    await check(sheet,id)
    assert.equal(await sheet.locator('[data-combo]').isVisible(),id!=='pc')
    const lastRow=await sheet.locator('[data-control-row=blink]').boundingBox()
    const dialog=await page.locator('#dialog').boundingBox()
    assert.ok(lastRow.y+lastRow.height<=dialog.y+dialog.height,`Blink fits in landscape on ${id}`)
  }
  await page.setViewportSize({width:353,height:768})
  await check(sheet,'pc')
  await sheet.locator('[data-layout=ps]').tap()
  await check(sheet,'ps')
  await sheet.locator('[data-layout=pc]').tap()
  await page.locator('#dialog [data-do=close]').tap()
  await check(kit,'pc')
  await kit.locator('[data-layout=xbox]').tap()
  await check(kit,'xbox')
  await page.reload()
  await check(kit,'xbox')
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  assert.deepEqual(errors,[])
})

test('ultimate haste at 320px shows combined cooldowns and remembers the item filter',async t=>{
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{viewport:{width:320,height:844}})
  const button=name=>page.getByRole('button',{name,exact:true})
  const choose=async (name,id)=>{
    await button(name).click()
    await page.locator(`dialog.choice-sheet[open] [data-option="${id}"]`).click()
  }
  const ultimate=page.locator('[data-ability=ultimate]')
  const filter='Filter items by stat or effect'
  const checkItems=async ()=>{
    assert.equal(await button(filter).getAttribute('value'),'ultimateHaste')
    assert.equal(await page.locator('#dialog [data-filter][aria-pressed=true]').getAttribute('data-filter'),'Tier 3')
    assert.deepEqual(await page.locator('#options [data-value]').evaluateAll(nodes=>nodes.map(el=>el.dataset.value).sort()),
      ['elysia','necrosis','spear-of-desolation','tyranny','warp-stream'])
    assert.ok(await page.locator('#options').evaluate(el=>el.scrollWidth<=el.clientWidth))
  }
  await page.goto(`${base}#heroes/murdock`)
  await choose('Long Arm of the Law rank','2')
  assert.match(await ultimate.locator('.timing').innerText(),/Cooldown 120s/)
  await button('Item 1').click()
  await choose(filter,'ultimateHaste')
  await checkItems()
  await page.locator('#options [data-value=tyranny]').click()
  assert.match(await ultimate.locator('.timing').innerText(),/120\s*→\s*92\.31s/)
  assert.match(await ultimate.locator('.haste-detail').innerText(),/10 ability haste \+ 20 ultimate haste = 30 total/)
  assert.equal(await page.locator('.haste-detail').count(),1)
  await page.evaluate(()=>document.fonts.ready)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  assert.ok(await ultimate.evaluate(el=>el.scrollWidth<=el.clientWidth))
  if(process.env.SNAPSHOTS) await ultimate.screenshot({path:join(process.env.SNAPSHOTS,'ultimate-haste-320.png')})
  await page.reload()
  await button('Item 2').click()
  await checkItems()
  assert.deepEqual(errors,[])
})

test('ranked form guides legal bans and picks at 320px and expires on reload', async t=>{
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{viewport:{width:320,height:844}})
  // Keep the result deterministic even when a new leaderboard is staged.
  const roster=require(join(root,'data','heroes.json'))
  const heroes=Object.fromEntries(roster.map(({id})=>[id,{win:50,priority:0}]))
  Object.assign(heroes,{
    renna:{win:55.7,priority:3.3}, murdock:{win:52.1,priority:.9},
    'iggy-scorch':{win:51.5,priority:.7}, khaimera:{win:51.3,priority:.5},
    'lt-belica':{win:51.2,priority:.4}, kira:{win:54.1,priority:.3}
  })
  const form={asOf:new Date().toISOString(),patches:['1.19','1.19.1'],heroes}
  await page.route(`${base}data/ranked-form.json*`,route=>route.fulfill({json:form}))
  await page.goto(base)
  const card=page.locator('.ranked-picks [data-pick=murdock]')
  const firstPick=page.locator('.ranked-picks [data-pick]').first()
  const quick=page.locator('#options .quick-picks [data-value]')
  const second=page.locator('[data-ban="1"]')
  assert.match(await card.locator('.ranked-rate').innerText(),/52\.10?%/)
  // Use last pick to keep the blind-pick bonus out of both comparisons.
  await page.locator('[data-first-pick=them]').click()
  await page.locator('[data-position="5"]').click()
  assert.equal(await firstPick.getAttribute('data-pick'),'kira')
  const source=page.locator('.ranked-picks .ranked-info summary')
  assert.match(await source.innerText(),/1\.19\b.*1\.19\.1/)
  await source.click()
  assert.equal(await page.locator('a.ranked-source').getAttribute('href'),'https://pred.gg/heroes')
  await source.click()
  await page.locator('[data-ban="0"]').click()
  assert.equal(await quick.first().getAttribute('data-value'),'renna')
  assert.match(await quick.first().locator('.ranked-rate').innerText(),/55\.70?%/)
  await page.evaluate(()=>document.fonts.ready)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  assert.ok(await page.locator('#options').evaluate(el=>el.clientWidth>=el.scrollWidth))
  if(process.env.SNAPSHOTS) await page.screenshot({path:join(process.env.SNAPSHOTS,'ranked-bans-320.png')})
  await quick.first().click()
  await second.click()
  assert.equal(await quick.first().getAttribute('data-value'),'murdock')
  assert.equal(await page.locator('#options .quick-picks [data-value=renna]').count(),0)
  await page.locator('#dialog [data-do=close]').click()
  await page.locator('[data-seat="0"]').click()
  assert.match(await page.locator('.quick-picks [data-value=murdock] .ranked-rate').innerText(),/52\.10?%/)
  form.asOf=new Date(0).toISOString()
  await page.reload()
  await card.waitFor()
  assert.equal(await firstPick.getAttribute('data-pick'),'murdock')
  assert.equal(await card.locator('.ranked-rate').count(),0)
  await second.click()
  assert.equal(await quick.count(),0)
  await page.locator('#options [data-value=murdock]').click()
  assert.equal(await card.count(),0)
  assert.deepEqual(errors,[])
})

test('ranked pick positions swap without moving builds or selecting text', async t=>{
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const touch=engine==='chromium'
  const page=await fixturePage(browser,errors,{hasTouch:touch,isMobile:touch,viewport:{width:320,height:844}})
  await page.goto(base)
  assert.match(await page.locator('[data-first-pick=us]').innerText(),/Dawn/i)
  const dusk=page.locator('[data-first-pick=them]')
  assert.match(await dusk.innerText(),/Dusk/i)
  await dusk.click()
  const seat=id=>page.locator(`[data-seat="${id}"]`)
  const number=n=>page.locator(`.allies [data-position="${n}"]`)
  const order=(p,team='.allies')=>p.locator(`${team} .draft-seat`).evaluateAll(nodes=>nodes.map(el=>Number(el.dataset.orderSeat)))
  const choose=async (button,id)=>{
    await button.click()
    await page.getByRole('searchbox').fill(id)
    await page.locator(`#dialog [data-value="${id}"]`).click()
  }
  // An enemy ban can be entered first, before any ally bans or picks.
  await choose(page.locator('[data-ban="2"]'),'murdock')
  assert.equal(await page.locator('[data-pick=murdock]').count(),0)
  await choose(seat(1),'grux')
  await page.locator('[data-choice=augment][value=chieftains-blink]').click()
  if(touch) await number(5).tap()
  else await number(5).click()
  assert.deepEqual(await order(page),[4,1,2,3,0])
  assert.match(await page.locator('.pick-order [role=status]').innerText(),/#10\b/)
  await page.locator('.teams').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  const swipe=touch ? await touchSwipe(page) : null
  if(swipe) {
    const start=await midpoint(seat(1))
    const end=await midpoint(seat(0))
    const scroll=await page.evaluate(()=>scrollY)
    await swipe(start,end,true)
    assert.deepEqual(await order(page),[4,1,2,3,0])
    await swipe(start,end)
    assert.equal(await page.evaluate(()=>scrollY),scroll)
  } else await seat(1).dragTo(seat(0))
  assert.deepEqual(await order(page),[4,0,2,3,1])
  assert.equal(await page.locator('dialog[open]').count(),0)
  if(touch) {
    // A quick tap where the drag ended still gets its own action.
    await seat(1).tap()
    await page.locator('#dialog[open] [data-do=close]').tap()
  }
  const drag=async (from,to)=>{
    const a=await midpoint(from)
    const b=await midpoint(to)
    await page.mouse.move(a.x,a.y)
    await page.mouse.down()
    await page.mouse.move(b.x,b.y,{steps:10})
    assert.equal(await page.evaluate(()=>getSelection().toString()),'')
    await page.mouse.up()
    assert.equal(await page.locator('dialog[open]').count(),0)
  }
  await drag(number(3),number(1))
  assert.deepEqual(await order(page),[2,0,4,3,1])
  await drag(seat(1),seat(5))
  // Keyboard swaps also stay within one team and keep focus on the same player.
  await seat(5).press('ArrowLeft')
  await seat(5).press('ArrowRight')
  assert.ok(await seat(5).evaluate(el=>el===document.activeElement))
  const verify=async p=>{
    assert.equal(await p.locator('[data-first-pick=them]').getAttribute('aria-pressed'),'true')
    assert.deepEqual(await order(p),[2,0,4,3,1])
    assert.deepEqual(await order(p,'.enemy'),[6,5,7,8,9])
    assert.match(await p.locator('.pick-order [role=status]').innerText(),/#3\b/)
    assert.match(await p.locator('[data-seat="1"]').innerText(),/Grux/i)
    assert.equal(await p.locator('[data-setup="1"]').innerText(),'1/4')
    assert.equal(await p.locator('[data-pick=murdock]').count(),0)
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  }
  await verify(page)
  await page.locator('#share').click()
  const receiver=await fixturePage(browser,errors)
  await receiver.goto(await page.locator('#share-link').inputValue())
  await verify(receiver)
  // The hero picker gives immediate access to the same legal candidates
  // even when the cards below the draft are outside the phone viewport.
  const picks=await page.locator('.ranked-picks [data-pick]').evaluateAll(nodes=>nodes.map(el=>el.dataset.pick))
  const mine=receiver.locator('[data-seat="0"]')
  await mine.click()
  const quick=receiver.locator('#options .quick-picks [data-value]')
  await quick.first().waitFor()
  assert.deepEqual(await quick.evaluateAll(nodes=>nodes.map(el=>el.dataset.value)),picks)
  const name=await quick.first().locator('strong').innerText()
  await quick.first().click()
  assert.equal(await mine.locator('.seat-name').innerText(),name)
  assert.equal(await receiver.locator('.ranked-picks').count(),0)
  await page.reload()
  await verify(page)
  if(swipe) {
    await seat(1).evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    const point=await midpoint(seat(1))
    const scroll=await page.evaluate(()=>scrollY)
    await swipe(point,{...point,y:point.y-120})
    await page.waitForFunction(before=>scrollY>before+25,scroll)
    assert.equal(await page.locator('dialog[open]').count(),0)
    await verify(page)
  }
  await page.locator('#mode').click()
  await page.locator('dialog.choice-sheet [data-option=Standard]').click()
  await page.getByRole('button',{name:'Switch mode'}).click()
  assert.equal(await page.locator('[data-first-pick],[data-position],[data-order-seat],[data-ban]').count(),0)
  assert.deepEqual(errors,[])
})

test('ranked counters, crest evolution and fight settings survive reload and sharing', async t => {
  const browser = await driver.launch()
  t.after(() => browser.close())
  const errors = []
  const page = await fixturePage(browser,errors)
  await page.setViewportSize({width:390,height:844})
  const capture = async label=>{
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth - innerWidth),0,label)
    if(process.env.SNAPSHOTS) await page.screenshot({
      path:join(process.env.SNAPSHOTS,`${label}-390.png`),fullPage:true
    })
  }
  const pick = async (seat,id) => {
    await page.locator(`[data-seat="${seat}"]`).click()
    await page.getByRole('searchbox').fill(id)
    await page.locator(`#dialog [data-value="${id}"]`).click()
  }
  await page.goto(base)
  await page.locator('[data-first-pick=us]').click()
  assert.equal(await page.locator('[data-first-pick=us]').getAttribute('aria-pressed'),'true')
  await pick(1,'gadget')
  await pick(5,'kallari')
  assert.match(await page.locator('.pick-order').innerText(),/Enemy team picks next/i)
  const counter = page.getByRole('button',{name:'Counter with Murdock',exact:true})
  assert.match(await counter.innerText(),/Buckshot.*Kallari/i)
  await capture('ranked-counters')
  await counter.click()
  await page.getByRole('button',{name:'In game',exact:true}).click()
  await page.locator('[data-slot=crest]').click()
  const marksman=page.locator('[data-crest-path=marksman-crest]')
  await page.locator('[data-crest-path=marksman-crest] > summary').click()
  const choices=marksman.locator('[data-value]')
  assert.deepEqual(await choices.evaluateAll(buttons=>buttons.map(button=>button.dataset.value)),
    ['marksman-crest','sharpshooter-crest','pacifier','liberator','eviscerator','exodus'])
  await marksman.locator('[data-value=liberator]').scrollIntoViewIfNeeded()
  assert.ok(await page.locator('#options').evaluate(el=>el.clientWidth>=el.scrollWidth))
  await capture('crest-progression')
  await marksman.locator('[data-value=liberator]').click()
  assert.match(await page.locator('[data-slot=crest]').innerText(),/Liberator/i)
  await page.locator('[data-seat="5"]').click()
  // Only game roles and the explicit unknown choice may reach match state.
  await page.locator('[data-score-role]').evaluate(control=>{
    control.value='Unlisted role'
    control.dispatchEvent(new Event('change',{bubbles:true}))
  })
  assert.equal(await page.locator('[data-score-role]').getAttribute('value'),'')
  await page.getByRole('button',{name:'Scoreboard role',exact:true}).click()
  await page.locator('dialog.choice-sheet[open] [data-option=Jungle]').click()
  assert.match(await page.locator('[data-seat="5"]').innerText(),/Jungle/i)
  await page.locator('[data-slot="0"]').click()
  await page.locator('#dialog [data-filter="Tier 1"]').click()
  await page.getByRole('searchbox').fill('tunic')
  await page.getByRole('button',{name:'Done',exact:true}).click()

  await page.locator('details.fight > summary').click()
  const slider=page.locator('#fight-seconds')
  assert.equal(await slider.inputValue(),'20')
  await slider.press('End')
  assert.equal(await slider.inputValue(),'60')
  const waitForOdds = async p=>{
    await p.locator('[data-team-odds] .sim-values').first().waitFor({state:'attached',timeout:30000})
  }
  await waitForOdds(page)
  const teamOdds=await page.locator('[data-team-odds]').innerText()
  const duelOdds=await page.locator('[data-duel-odds]').innerText()
  await capture('fight')
  await page.locator('#share').click()
  const link=page.locator('#share-link')
  await link.waitFor()
  assert.equal(await link.evaluate(field=>field.readOnly),true)
  const href=await link.inputValue()
  assert.ok(new URL(href).searchParams.get('m'))
  await page.waitForURL(url=>Boolean(url.searchParams.get('m')))

  const verifyMatch=async p=>{
    await p.locator('details.fight[open] #fight-seconds').waitFor()
    assert.equal(await p.locator('#fight-seconds').inputValue(),'60')
    assert.match(await p.locator('[data-seat="5"]').innerText(),/Kallari/i)
    assert.match(await p.locator('[data-seat="5"]').innerText(),/Jungle/i)
    assert.equal(await p.getByRole('button',{name:'Scoreboard role',exact:true}).getAttribute('value'),'Jungle')
    await waitForOdds(p)
    assert.equal(await p.locator('[data-team-odds]').innerText(),teamOdds)
    assert.equal(await p.locator('[data-duel-odds]').innerText(),duelOdds)
    await p.locator('[data-slot="0"]').click()
    assert.equal(await p.locator('#dialog [data-filter="Tier 1"]').getAttribute('aria-pressed'),'true')
    assert.equal(await p.getByRole('searchbox').inputValue(),'tunic')
    await p.getByRole('button',{name:'Done',exact:true}).click()
    await p.locator('[data-seat="0"]').click()
    assert.match(await p.locator('[data-slot=crest]').innerText(),/Liberator/i)
    await p.getByRole('button',{name:'Draft',exact:true}).click()
    assert.equal(await p.locator('[data-first-pick=us]').getAttribute('aria-pressed'),'true')
  }
  await page.reload()
  await verifyMatch(page)
  const receiver=await fixturePage(browser,errors)
  await receiver.goto(href)
  await verifyMatch(receiver)
  // Two edits in the same task must survive a reload before the URL is encoded.
  await receiver.waitForURL(url=>Boolean(url.searchParams.get('m')))
  await receiver.evaluate(()=>{
    document.querySelector('[data-view="Heroes"]').click()
    document.querySelector('[data-view="Draft"]').click()
  })
  assert.equal(new URL(receiver.url()).hash,'')
  await receiver.reload()
  await receiver.locator('[data-view="Draft"][aria-pressed=true]').waitFor()
  assert.match(await receiver.locator('[data-seat="5"]').innerText(),/Kallari/i)
  assert.deepEqual(errors,[])
})

// Preferred arrows can render immediately. Wait for the worker's result before
// reading simulated arrows, comparing odds or starting another interaction.
const readyFight = page => page.locator('.fight:not([aria-busy=true]) [data-duel-odds] .sim-values')
  .waitFor({state:'visible', timeout:30000})

test('share a 2v3 with a late jungler, personal kill counters and buff exceptions', async t=>{
  const {encodeMatch}=await import('../share.js')
  const {newMatch,player}=await import('../match.js')
  const m=newMatch()
  m.view='In game'
  m.fight.expanded=true
  for(const [seat,hero,role] of [[0,'wraith','Carry'],[1,'zinx','Support'],[5,'murdock','Carry'],[6,'dekker','Support'],[7,'grux','Jungle']]) {
    m.players[seat]={...player(hero),level:10,role}
  }
  Object.assign(m.players[0],{eternal:'xyris',minors:['iron-will','bone-collector'],conditions:{unitKills:99}})
  m.players[0].items[0]='manta-scythe'
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors)
  await page.setViewportSize({width:390,height:844})
  await page.goto(`${base}?m=${await encodeMatch(m)}`)
  const select=async (field,choice)=>{
    await page.locator(field).click()
    if(field==='[data-plan=edit]') assert.equal(await page.locator('dialog.choice-sheet[open] .choice-list.numeric').count(),0)
    await page.locator(`dialog.choice-sheet[open] [data-option="${choice}"]`).click()
  }
  const slider='input[type=range][data-condition=unitKills]'
  await page.locator('.kills summary').click()
  await page.locator(slider).press('ArrowRight')
  assert.match(await page.locator('.kills').innerText(),/Bone Collector \+10%/)
  await page.locator('input[type=range][data-condition=mantaLeaders]').press('ArrowRight')
  assert.match(await page.locator('.kills').innerText(),/Insatiable Harvest \+0\.5 physical power/)
  for(const i of [1,6,7]) await page.locator(`[data-fighter="${i}"]`).click()
  assert.equal(await page.locator('[data-size]').innerText(),'2 vs 3')
  await page.locator('.plans summary').click()
  await page.locator('[data-plan=at]').press('ArrowRight')
  await select('[data-plan=target]',0)
  await select('[data-plan=style]','pressure')
  await select('[data-fight=terrain]','pads')
  await page.locator('.objectives summary').click()
  await select('[data-objective=us]',3)
  await select('[data-objective=prime]','them')
  await page.locator('[data-objective=prime-p7]').uncheck()
  await readyFight(page)
  const odds=await page.locator('[data-duel-odds]').innerText()
  assert.match(odds,/\d+(?:%|\/120)/)
  await page.locator('.fighter-results > summary').click()
  assert.equal(await page.locator('.fighter-result').count(),5)
  await select('[data-plan=edit]',1)
  await select('[data-plan=edit]',7)
  await readyFight(page)
  assert.equal(await page.locator('.fighter-results[open]').count(),1)
  for(const width of [320,390,760,1280]) {
    await page.setViewportSize({width,height:844})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
    if(process.env.SNAPSHOTS && [390,1280].includes(width))
      await page.locator('.duel').screenshot({path:join(process.env.SNAPSHOTS,`gank-${width}.png`)})
  }
  await page.locator('#share').click()
  const link=await page.locator('#share-link').inputValue()
  const receiver=await fixturePage(browser,errors)
  await receiver.goto(link)
  await readyFight(receiver)
  assert.equal(await receiver.locator('[data-duel-odds]').innerText(),odds)
  assert.equal(await receiver.locator('[data-plan=at]').inputValue(),'1')
  for(const [key,value] of [['plan=edit','7'],['plan=target','0'],['plan=style','pressure'],['fight=terrain','pads'],['objective=us','3'],['objective=prime','them']])
    assert.equal(await receiver.locator(`[data-${key}]`).getAttribute('value'),value)
  assert.equal(await receiver.locator('[data-objective=prime-p7]').isChecked(),false)
  assert.equal(await receiver.locator(slider).inputValue(),'100')
  for(const i of [2,8,9]) await receiver.locator(`[data-fighter="${i}"]`).click()
  await readyFight(receiver)
  assert.equal(await receiver.locator('[data-size]').innerText(),'3 vs 5')
  assert.equal(await receiver.locator('.fighter-result').count(),8)
  assert.deepEqual(errors,[])
})

test('drag fighters to set, change and clear focus and aid, then share', async t=>{
  const {encodeMatch}=await import('../share.js')
  const {newMatch,player}=await import('../match.js')
  const m=newMatch()
  m.view='In game'
  m.fight.expanded=true
  m.fight.group={seats:[0,1,5,6,7],edit:0,plans:{}}
  for(const [seat,hero,role] of [[0,'wraith','Carry'],[1,'zinx','Support'],[5,'murdock','Carry'],[6,'muriel','Support'],[7,'grux','Jungle']]) {
    m.players[seat]={...player(hero),level:10,role}
  }
  // Both supports have a hurt teammate available on their first cast.
  m.players[0].hp=m.players[5].hp=60
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors)
  await page.goto(`${base}?m=${await encodeMatch(m)}`)
  await readyFight(page)
  const fighter = i => page.locator(`[data-fighter="${i}"]`)
  const arrow = (p,from,to,kind='.preferred') =>
    p.locator(`.fight-lines ${kind}[data-from="${from}"][data-to="${to}"]`)
  const center=async locator=>{
    const box=await locator.boundingBox()
    assert.ok(box)
    return [box.x+box.width/2, box.y+box.height/2]
  }
  const drag=async (from,to)=>{
    const board=page.locator('.lineup-board')
    await board.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    const start=await center(fighter(from))
    const end=to==='outside' ? await center(page.locator('[data-size]')) : await center(fighter(to))
    await page.mouse.move(...start)
    await page.mouse.down()
    // Move far enough to engage a real drag before returning to the source.
    if(from===to) await page.mouse.move(...await center(fighter(5)),{steps:6})
    await page.mouse.move(...end,{steps:10})
    await page.mouse.up()
    await readyFight(page)
    assert.equal(await page.locator('[data-size]').innerText(),'2 vs 3')
  }
  assert.ok(await page.locator('.fight-lines .simulated.from-ally').count())
  assert.ok(await page.locator('.fight-lines .simulated.from-enemy').count())
  assert.equal(await page.locator('.fight-lines .preferred').count(),0)
  assert.equal(await arrow(page,1,0,'.simulated.aid').count(),1,'Zinx heals Wraith')
  assert.equal(await arrow(page,6,5,'.simulated.aid').count(),1,'Muriel shields Murdock')
  assert.match((await page.locator('.aid-result').allTextContents()).join('\n'),/Wraith .*healed/)
  assert.match((await page.locator('.aid-result').allTextContents()).join('\n'),/Murdock .*shield/)
  await drag(0,5)
  assert.ok(await arrow(page,0,5).count())
  const tip=await arrow(page,0,5).evaluate(path=>{
    const point=path.getPointAtLength(path.getTotalLength()/2).matrixTransform(path.getScreenCTM())
    return [point.x,point.y]
  })
  await page.mouse.click(...tip)
  await readyFight(page)
  assert.equal(await arrow(page,0,5).count(),0)
  await drag(0,5)
  await drag(0,6)
  assert.equal(await arrow(page,0,5).count(),0)
  assert.ok(await arrow(page,0,6).count())
  await drag(0,'outside')
  await drag(0,0)
  assert.ok(await arrow(page,0,6).count())
  await drag(0,6)
  assert.equal(await arrow(page,0,6).count(),0)
  await drag(5,0)
  await drag(1,6)
  await drag(1,0)
  const verifyLinks=async p=>{
    assert.equal(await arrow(p,5,0).count(),1)
    assert.equal(await arrow(p,1,6).count(),1)
    assert.equal(await arrow(p,1,0,'.preferred.aid').count(),1)
    assert.equal(await arrow(p,1,0,'.simulated.aid').count(),1)
    assert.equal(await arrow(p,0,6).count(),0)
  }
  await verifyLinks(page)
  await drag(1,0)
  assert.equal(await arrow(page,1,0,'.preferred.aid').count(),0)
  assert.ok(await arrow(page,1,6).count())
  await drag(1,0)
  await fighter(7).click()
  await readyFight(page)
  assert.equal(await page.locator('[data-size]').innerText(),'2 vs 2')
  await verifyLinks(page)
  await page.locator('#share').click()
  const href=await page.locator('#share-link').inputValue()
  const receiver=await fixturePage(browser,errors)
  await receiver.setViewportSize({width:390,height:844})
  await receiver.goto(href)
  await readyFight(receiver)
  assert.equal(await receiver.locator('[data-size]').innerText(),'2 vs 2')
  await verifyLinks(receiver)
  if(process.env.SNAPSHOTS) await receiver.locator('.duel').screenshot({
    path:join(process.env.SNAPSHOTS,'target-arrows-390.png')
  })
  assert.deepEqual(errors,[])
})

if(engine==='chromium') test('touch aim on a narrow board preserves scrolling, taps and the other preference',async t=>{
  const {encodeMatch}=await import('../share.js')
  const {newMatch,player}=await import('../match.js')
  const m=newMatch()
  m.view='In game'
  m.role='Offlane'
  m.fight.expanded=true
  m.fight.group={seats:[0,4,5,9],edit:9,plans:{}}
  for(const [seat,hero] of [[0,'murdock'],[1,'crunch'],[4,'zinx'],[5,'akeron'],[6,'grux'],[9,'adele']])
    m.players[seat]={...player(hero),level:10}
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{hasTouch:true,isMobile:true,viewport:{width:320,height:740}})
  await page.goto(`${base}?m=${await encodeMatch(m)}`)
  await readyFight(page)
  const card=i=>page.locator(`[data-fighter="${i}"]`)
  const swipe=await touchSwipe(page)
  await page.locator('.lineup-board').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  const y=await page.evaluate(()=>scrollY)
  const drag=async (a,b,abort)=>swipe(await midpoint(card(a)),await midpoint(card(b)),abort)
  const lines=async()=>page.locator('.fight-lines path.preferred').evaluateAll(paths=>paths.map(p=>[+p.dataset.from,+p.dataset.to]).sort())
  await drag(4,5)
  await drag(4,0)
  await drag(9,0)
  await drag(4,9,true)
  await drag(0,4)
  assert.deepEqual(await lines(),[[4,0],[4,5],[9,0]])
  assert.equal(await page.evaluate(()=>scrollY),y)
  await drag(4,0)
  assert.deepEqual(await lines(),[[4,5],[9,0]])
  await drag(1,6)
  assert.equal(await page.locator('[data-size]').innerText(),'3 vs 3')
  await card(6).tap()
  await readyFight(page)
  assert.equal(await page.locator('[data-size]').innerText(),'3 vs 2')
  const point=await midpoint(page.locator('.fight-lines'))
  await swipe({...point,y:point.y+55},{...point,y:point.y-55})
  await page.waitForFunction(before=>scrollY>before+25,y)
  assert.deepEqual(await lines(),[[4,5],[9,0]])
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  assert.deepEqual(errors,[])
})

test('rapid item entry switches teams, saves each tap and protects full builds', async t => {
  const {newMatch,player} = await import('../match.js')
  const {encodeMatch} = await import('../share.js')
  const browser = await driver.launch()
  t.after(() => browser.close())
  const errors = []
  const page = await fixturePage(browser,errors,{hasTouch:true,isMobile:true,viewport:{width:390,height:844}})
  const match = newMatch()
  match.view = 'In game'
  match.players[0] = player('murdock')
  match.players[5] = player('gideon')
  await page.goto(`${base}?m=${await encodeMatch(match)}`)
  const grid = page.locator('#options.quick-grid')
  const tiles = grid.locator('button[data-value]')
  const seat = i => page.locator(`[data-quick-seat="${i}"]`)
  const slot = i => page.locator(`[data-quick-slot="${i}"]`)
  const equipped = async i => (await slot(i).getAttribute('aria-label')).split(' · ')[1]
  const tap = selector => page.locator(selector).tap()
  const checkLayout = async (width,height,min) => {
    await page.setViewportSize({width,height})
    await page.evaluate(()=>document.fonts.ready)
    assert.ok(await page.locator('#dialog').evaluate(el=>el.scrollWidth<=el.clientWidth))
    const visible = await grid.evaluate(el=>{
      const box = el.getBoundingClientRect()
      return [...el.children].filter(button=>{
        const rect = button.getBoundingClientRect()
        return rect.top>=box.top && rect.bottom<=Math.min(box.bottom,innerHeight)
      }).length
    })
    assert.ok(visible>=min,`${width}×${height} showed just ${visible} complete tiles`)
  }
  await tap('[data-team-shop="1"]')
  await grid.waitFor()
  assert.equal(await seat(5).getAttribute('aria-pressed'),'true')
  assert.equal(await grid.locator('.changes,.recipe,.reason').count(),0)
  assert.equal(await page.getByRole('searchbox').evaluate(el=>el===document.activeElement),false)
  await page.evaluate(()=>document.documentElement.style.setProperty('--safe-x','60px'))
  await checkLayout(844,390,15)
  if (process.env.SNAPSHOTS) await page.screenshot({path:join(process.env.SNAPSHOTS,'quick-items-844.png')})
  const sheet = await page.locator('#dialog').boundingBox()
  assert.ok(sheet.x>=60 && sheet.x+sheet.width<=844-60)
  await tap('[data-quick-filter]')
  await checkLayout(844,390,15)
  await tap('[data-quick-mode]')
  const results=await page.locator('#options.list').boundingBox()
  const filters=await page.locator('.filters').boundingBox()
  assert.ok(results.x>=filters.x+filters.width && results.height>=300)
  await tap('[data-quick-mode]')
  await page.evaluate(()=>document.documentElement.style.removeProperty('--safe-x'))
  await checkLayout(568,320,9)
  await tap('[data-quick-filter]')
  await checkLayout(320,568,6)
  await checkLayout(1280,850,30)
  await checkLayout(390,844,20)
  const names = await tiles.evaluateAll(list=>list.map(el=>el.title))
  await tiles.nth(0).tap()
  await tiles.nth(1).tap()
  assert.deepEqual(await tiles.evaluateAll(list=>list.map(el=>el.title)),names)
  assert.equal(await equipped(0),names[0])
  assert.equal(await equipped(1),names[1])
  assert.equal(await slot(2).getAttribute('aria-pressed'),'true')
  if (process.env.SNAPSHOTS) await page.screenshot({path:join(process.env.SNAPSHOTS,'quick-items-390.png')})
  await seat(0).tap()
  const mine = await tiles.first().getAttribute('title')
  assert.notEqual(mine,names[0])
  await tiles.first().tap()
  await seat(5).tap()
  await tap('[data-undo-item]')
  assert.equal(await equipped(1),'Empty')
  await tiles.nth(1).tap()
  await seat(0).tap()
  assert.equal(await equipped(0),mine)
  // Interrupt a session without Done. Both inventories must already be saved.
  await page.reload()
  const first = page.locator('[data-slot="0"]')
  assert.equal(await first.getAttribute('aria-label'),`Item 1 · ${mine}`)
  await tap('[data-team-shop="1"]')
  assert.equal(await equipped(1),names[1])
  await tap('[data-quick-mode]')
  await page.locator('#options .recipe').first().waitFor({state:'attached'})
  await tap('[data-quick-mode]')
  await grid.evaluate(el=>{el.scrollTop=500})
  const scrolled = await grid.evaluate(el=>el.scrollTop)
  const id = await grid.evaluate(el=>[...el.querySelectorAll('button:enabled')].find(tile=>{
    const rect=tile.getBoundingClientRect(), box=el.getBoundingClientRect()
    return rect.top>=box.top && rect.bottom<=box.bottom
  }).dataset.value)
  await grid.locator(`[data-value="${id}"]`).tap()
  assert.equal(await grid.evaluate(el=>el.scrollTop),scrolled)
  for(let i=3;i<6;i++) await grid.locator('button:enabled').first().tap()
  assert.equal(await grid.locator('button:enabled').count(),0)
  assert.equal(await page.locator('[data-quick-mode]').isDisabled(),true)
  await slot(0).tap()
  await tap('.quick-current .remove')
  assert.equal(await equipped(0),'Empty')
  await tap('[data-undo-item]')
  assert.equal(await equipped(0),names[0])
  await tap('.quick-done')
  await grid.waitFor({state:'hidden'})
  await page.locator('[data-slot="5"][aria-label*="·"]').waitFor()
  assert.equal(await first.getAttribute('aria-label'),`Item 1 · ${names[0]}`)
  assert.deepEqual(errors,[])
})

test('item goals follow the edited slot and sync with compact swap advice for that hero',async t=>{
  const {laneMatch}=await import('./lane-match.js')
  const {encodeMatch}=await import('../share.js')
  const m=laneMatch()
  m.active=0
  m.explain=false
  m.players[0].level=m.players[5].level=18
  m.players[0].items=['tainted-rounds','demon-edge','sky-splitter','demolisher','equinox','heretics-blade']
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{hasTouch:true,isMobile:true,viewport:{width:353,height:768}})
  await page.goto(`${base}?m=${await encodeMatch(m)}`)
  const button=name=>page.getByRole('button',{name,exact:true})
  const tap=selector=>page.locator(selector).tap()
  const sheet=page.locator('dialog.choice-sheet[open]')
  const choose=async (name,value)=>{
    await button(name).tap()
    await sheet.locator(`[data-option="${value}"]`).tap()
    await sheet.waitFor({state:'hidden'})
  }
  const openItems=async ()=>{
    await tap('[data-slot="1"]')
    await button('Filters').tap()
  }
  const order=()=>page.locator('#options [data-value]:enabled').evaluateAll(nodes=>nodes.map(n=>n.dataset.value))
  const vanquisher=page.locator('#options [data-value=vanquisher] .goal-delta')
  await openItems()
  await choose('Filter items by stat or effect','physicalPower')
  const fit=await order()
  await button('Sort items').tap()
  for(const name of ['Overpower enemy','Burst damage','Sustain','Survive burst'])
    assert.ok(await sheet.getByRole('button',{name,exact:true}).isVisible(),name)
  assert.ok(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth))
  await sheet.locator('[data-option=overpower]').tap()
  await sheet.waitFor({state:'hidden'})
  const damage=await order()
  assert.notDeepEqual(damage,fit)
  assert.deepEqual(damage.toSorted(),fit.toSorted())
  const gains=(await page.locator('#options [data-value]:enabled .goal-delta').allTextContents())
    .map(label=>Number.parseFloat(label.replace('−','-')))
  assert.equal(gains.length,damage.length)
  assert.ok(gains[0]>gains.at(-1))
  assert.deepEqual(gains,gains.toSorted((a,b)=>b-a))
  assert.ok(await page.locator('#options').evaluate(el=>el.scrollWidth<=el.clientWidth))
  if(process.env.SNAPSHOTS) await page.screenshot({path:join(process.env.SNAPSHOTS,'goal-items-353.png')})
  const replacingDemonEdge=await vanquisher.innerText()
  await tap('[data-quick-slot="2"]')
  assert.notEqual(await vanquisher.innerText(),replacingDemonEdge)
  await tap('.quick-done')
  await page.locator('.suggest [data-shop=order][value=overpower]').waitFor()
  const card=page.locator('.suggest [data-details]').first()
  await card.scrollIntoViewIfNeeded()
  assert.ok(await card.locator('.goal-delta').isVisible())
  const delta=await card.locator('.goal-delta').innerText()
  assert.ok(delta.trim())
  await card.tap()
  assert.equal(await page.locator('.swap-option[open] summary .goal-delta').innerText(),delta)
  await tap('#dialog [data-do=close]')
  await choose('Sort suggestions','sustain')
  await page.reload()
  await page.locator('.suggest [data-shop=order][value=sustain]').waitFor({timeout:30000})
  await tap('[data-do=plan]')
  assert.equal(await button('Build profile').getAttribute('value'),'sustain')
  await tap('#dialog [data-do=close]')
  await openItems()
  assert.equal(await button('Sort items').getAttribute('value'),'sustain')
  assert.equal(await button('Filter items by stat or effect').getAttribute('value'),'physicalPower')
  assert.notDeepEqual(await order(),damage)
  await tap('[data-quick-seat="5"]')
  assert.equal(await button('Sort items').getAttribute('value'),'fit')
  await tap('[data-quick-seat="0"]')
  assert.equal(await button('Sort items').getAttribute('value'),'sustain')
  await tap('[data-clear-shop=item]')
  await tap('.quick-done')
  await page.locator('.suggest [data-shop=order][value=best]').waitFor({state:'attached'})
  assert.equal(await page.locator('.suggest .goal-delta').count(),0)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  assert.deepEqual(errors,[])
})

test('rotating a phone fits ten inventories beside their heroes without growing the controls',async t=>{
  const {newMatch,player}=await import('../match.js')
  const {encodeMatch}=await import('../share.js')
  const match=newMatch()
  match.view='In game'
  match.role='Offlane'
  const heroes=['murdock','khaimera','morigesh','adele','akeron','iggy-scorch','aurora','lt-belica','dekker','twinblast']
  const roles=['Offlane','Jungle','Midlane','Support','Carry']
  match.players=heroes.map((id,i)=>({
    ...player(id), role:i ? roles[i%5] : '', level:18, crest:'liberator', eternal:'xyris'
  }))
  match.players[5].items=['mindrazor','tainted-rounds','ruination','sky-splitter','draconum','solaris']
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{hasTouch:true,isMobile:true,viewport:{width:390,height:844}})
  await page.goto(`${base}?m=${await encodeMatch(match)}`)
  const board=page.locator('.scoreboard')
  await board.waitFor()
  await page.evaluate(()=>document.fonts.ready)
  const measure=()=>board.evaluate(el=>({
    face:el.querySelector('.lane-face').offsetWidth,
    name:getComputedStyle(el.querySelector('.lane-copy strong')).fontSize,
    height:el.offsetHeight
  }))
  const portrait=await measure()
  for (const [width,height,safe] of [[844,390,60],[874,402,62],[844,306,60],[568,320,0]]) {
    await page.setViewportSize({width,height})
    // WebKit's test viewport has no camera cutout.
    await page.evaluate(px=>document.documentElement.style.setProperty('--safe-x',`${px}px`),safe)
    const box=await board.boundingBox()
    assert.ok(box.x>=safe && box.x+box.width<=width-safe)
    assert.ok(box.height<=height && box.height<portrait.height)
    if(height>=375) assert.ok(box.y+box.height<=height-21,'keep the last lane above the home indicator')
    if(height===390) {
      if(process.env.SNAPSHOTS) await page.screenshot({path:join(process.env.SNAPSHOTS,'scoreboard-844.png')})
      const rotated=await measure()
      assert.equal(rotated.face,portrait.face)
      assert.equal(rotated.name,portrait.name)
    }
    const rows=await board.locator('.lane-player').evaluateAll(nodes=>nodes.map(row=>{
      const person=row.querySelector('.lane-person').getBoundingClientRect()
      const items=row.querySelector('.lane-items').getBoundingClientRect()
      return person.right<=items.left && person.height>=44 && items.height>=44 && row.scrollWidth<=row.clientWidth
    }))
    assert.equal(rows.filter(Boolean).length,10,`${width}×${height} should keep each inventory on its hero's row`)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  }
  await page.locator('[data-do="editHero"]').tap()
  const chips=page.locator('.filters .chips')
  assert.ok(await chips.evaluate(el=>el.scrollWidth<=el.clientWidth))
  const options=await page.locator('#options.tiles').boundingBox()
  assert.ok(options.height>=260,'keep the hero grid beside the filters even at 568 × 320')
  await chips.locator('[data-filter="Support"]').tap()
  await page.locator('.dialog-head [data-do=close]').tap()
  await page.setViewportSize({width:390,height:844})
  assert.deepEqual(await measure(),portrait)
  assert.deepEqual(errors,[])
})

test('fixed lanes swap heroes on the same team and record a single item in two taps',async t=>{
  const {newMatch,player}=await import('../match.js')
  const {encodeMatch}=await import('../share.js')
  const m=newMatch()
  m.view='In game'
  m.role='Carry'
  m.players[0]={...player('kira'),level:11,crest:'ortus'}
  m.players[0].items[0]='sky-splitter'
  m.players[2]={...player('steel'),role:'Offlane'}
  m.players[5]={...player('riktor'),role:'Offlane'}
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{hasTouch:true,isMobile:true,viewport:{width:390,height:844}})
  // Capture the first layout before the worker can fill in the duel. A jump
  // here can move the crest button out from under a tap.
  await page.addInitScript(()=>{
    const observer=new MutationObserver(()=>{
      const card=document.querySelector('.fight[aria-busy] [data-team-odds]')
      if(!card) return
      observer.disconnect()
      window.pendingHeight=card.offsetHeight
    })
    observer.observe(document,{subtree:true,childList:true})
  })
  await page.goto(`${base}?m=${await encodeMatch(m)}`)
  const preview=page.locator('[data-team-odds] .sim-pair')
  await preview.waitFor({state:'visible', timeout:30000})
  assert.match(await preview.innerText(),/Kira[\s\S]*1v1[\s\S]*Riktor/)
  assert.equal(await preview.evaluate(el=>el.parentElement.offsetHeight-window.pendingHeight),0)
  const board=page.locator('.scoreboard')
  const person=id=>board.locator(`.lane-person[data-seat="${id}"]`)
  const face=id=>person(id).locator('.lane-face')
  const gear=board.locator('.lane-items[data-record="0"]')
  const verify=async (mine,ally)=>{
    await board.waitFor()
    for(const side of [0,1]){
      const rows=board.locator(`.lane-player[data-side="${side}"]`)
      assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(el=>el.dataset.lane)),
        ['Offlane','Jungle','Midlane','Support','Carry'])
    }
    for(const [id,lane] of [[0,mine],[2,ally],[5,'Offlane']])
      assert.equal(await person(id).evaluate(el=>el.closest('.lane-player').dataset.lane),lane)
    assert.match(await person(0).innerText(),/Kira/i)
    assert.match(await gear.getAttribute('title'),/Ortus.*Sky Splitter/)
    assert.equal(await page.locator('dialog[open]').count(),0)
    assert.equal(await page.evaluate(()=>getSelection().toString()),'')
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  }
  await verify('Carry','Offlane')
  await page.evaluate(()=>document.fonts.ready)
  await board.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  const swipe=engine==='chromium'?await touchSwipe(page):null
  const drag=async id=>{
    if(swipe) await swipe(await midpoint(face(0)),await midpoint(face(id)))
    else await face(0).dragTo(face(id))
  }
  await drag(5)
  await verify('Carry','Offlane')
  await drag(2)
  await verify('Offlane','Carry')
  await page.setViewportSize({width:844,height:390})
  await board.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  await drag(2)
  await verify('Carry','Offlane')
  await drag(2)
  await verify('Offlane','Carry')
  await person(0).press('ArrowDown')
  await verify('Jungle','Carry')
  await person(0).press('ArrowUp')
  await verify('Offlane','Carry')
  await page.reload()
  await verify('Offlane','Carry')
  await gear.tap()
  await page.locator('#options [data-value="solaris"]').tap()
  await page.locator('#dialog[open]').waitFor({state:'hidden'})
  await verify('Offlane','Carry')
  assert.match(await gear.getAttribute('title'),/Sky Splitter.*Solaris/)
  await page.setViewportSize({width:390,height:844})
  await page.locator('#status button').tap()
  assert.doesNotMatch(await gear.getAttribute('title'),/Solaris/)
  await gear.tap()
  await page.locator('#options [data-value="solaris"]').tap()
  await page.locator('#dialog[open]').waitFor({state:'hidden'})
  await page.reload()
  await verify('Offlane','Carry')
  assert.match(await gear.getAttribute('title'),/Sky Splitter.*Solaris/)
  assert.deepEqual(errors,[])
})

async function scoreboardImages(page) {
  // Render the catalogue signatures into a synthetic inventory. No private
  // photographs or external icon requests are needed in either browser.
  const images = await page.evaluate(({heroes,items}) => {
    const c = document.createElement('canvas')
    c.width = 960
    c.height = 160
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#eee'
    ctx.fillRect(0,0,c.width,c.height)
    const snapshot = () => c.toDataURL().split(',')[1]
    const blank = snapshot()
    function patch(x,y,w,code,artSize=w*.84) {
      ctx.fillStyle = '#161616'
      ctx.fillRect(x-w/2,y-w/2,w,w)
      if (!code) return
      const a = Int8Array.from(atob(code),v => v.charCodeAt(0))
      const q = document.createElement('canvas')
      q.width = q.height = 12
      const paint = q.getContext('2d')
      const pixels = paint.createImageData(12,12)
      for (let i=0;i<144;i++) {
        for(let k=0;k<3;k++) pixels.data[i*4+k] = 92 + 1.65*a[3*i+k]
        pixels.data[4*i+3] = 255
      }
      paint.putImageData(pixels,0,0)
      ctx.drawImage(q,x-artSize/2,y-artSize/2,artSize,artSize)
    }
    function row(x,hero,...slots) {
      patch(x-59,60,56,heroes[hero])
      for (let i=0;i<7;i++) patch(x+(i ? 44*i+9 : 0),100,40,items[slots[i]])
    }
    row(110,'kira','ortus','solaris','shortsword')
    const single = snapshot()
    row(600,'riktor','titan-crest','elafrost')
    row(110,'kira','marksman-crest','solaris','sky-splitter')
    const original = snapshot()
    row(110,'kira','sharpshooter-crest','imperator','sky-splitter')
    const swap = snapshot()
    // A tooltip covers Riktor and the first few slots. Leave the other boxes visible.
    ctx.fillStyle = '#101112'
    ctx.fillRect(450,15,300,120)
    row(110,'kira','liberator','sky-splitter')
    const sale = snapshot()
    // Let the first purchase fill the frame. An inset alone loses the
    // outline that distinguishes it from the nearest lookalike.
    ctx.fillStyle = '#eee'
    ctx.fillRect(0,0,c.width,c.height)
    patch(45,56,62,heroes.shinbi)
    const ids = ['obelisk','spirit-of-amir','golems-gift','codex']
    for (let i=0;i<7;i++) patch(110+(i ? 48*i+10 : 0),100,44,items[ids[i]],i===1 ? 52 : undefined)
    return {blank,single,original,swap,sale,edge:snapshot()}
  },require(join(root,'data','scan-catalog.json')))
  const choose = page.locator('.scan-files input').last()
  return key => choose.setInputFiles({name:'board.png',mimeType:'image/png',buffer:Buffer.from(images[key],'base64')})
}

async function scanFixture(t, width) {
  const browser = await driver.launch()
  t.after(() => browser.close())
  const errors = []
  const page = await fixturePage(browser,errors,{hasTouch:true,isMobile:true,viewport:{width,height:844}})
  await page.goto(base)
  await page.getByRole('button',{name:'In game',exact:true}).tap()
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('pred-matchup-v1')))
  await page.waitForURL(/\?m=/)
  return {page,errors,saved,upload:await scoreboardImages(page)}
}

test('scan a local image, review Tier 3 only, apply once and undo', async t => {
  const {page,errors,saved,upload} = await scanFixture(t,390)
  const before = await saved()
  const originalURL = page.url()
  await page.locator('[data-scan]').tap()
  await page.locator('.scan-files').waitFor()
  assert.equal(await page.locator('.scan-files input').first().getAttribute('capture'),'environment')
  const requests = []
  page.on('request',req=>{
    if (/^https?:/.test(req.url())) requests.push([req.method(),req.url()])
  })
  await upload('blank')
  await page.locator('.scan-intro [role=alert]').waitFor()
  await upload('single')
  await page.locator('[data-apply], .scan-intro [role=alert]').first().waitFor()
  assert.equal(await page.locator('[data-apply]').count(),1,await page.locator('#dialog').innerText())
  assert.ok(requests.every(([method,url])=>method==='GET' && url===`${base}data/scan-catalog.json`),JSON.stringify(requests))
  assert.equal(page.url(),originalURL)
  assert.deepEqual(await saved(),before)
  assert.match(await page.locator('[data-include]').innerText(),/Kira/)
  const fields = page.locator('.scan-fields')
  assert.match(await fields.innerText(),/Solaris/)
  const firstItem = fields.locator('button').filter({hasText:'Solaris'})
  assert.equal(await firstItem.getAttribute('aria-pressed'),'true')
  assert.equal(await firstItem.locator('small').textContent(),'Item 1')
  const slots = page.locator('.scan-slots')
  await slots.locator('summary').tap()
  assert.equal(await slots.locator('canvas').count(),7)
  assert.equal(await slots.locator('span').nth(0).getAttribute('aria-label'),'Crest · Ortus')
  assert.equal(await slots.locator('span').nth(1).getAttribute('aria-label'),'Item 1 · Solaris')
  assert.equal(await slots.locator('span').nth(2).textContent(),'T1')
  await slots.locator('summary').tap()
  assert.doesNotMatch(await fields.innerText(),/Shortsword/)
  await page.locator('[data-self]').tap()
  await page.locator('[data-include]').tap()
  assert.equal(await page.locator('[data-apply]').isDisabled(),true)
  await page.locator('[data-include]').tap()
  await page.locator('[data-apply]').tap()
  const me = (await saved()).players[0]
  assert.equal(me.hero,'kira')
  assert.equal(me.crest,'ortus')
  assert.deepEqual(me.items.filter(Boolean),['solaris'])
  await page.locator('#status button').tap()
  assert.deepEqual(await saved(),before)
  assert.deepEqual(errors,[])
})

test('scan keeps both purchases after the crest when the first icon fills its frame',async t=>{
  const {page,errors,saved,upload} = await scanFixture(t,390)
  await page.locator('[data-scan]').tap()
  await upload('edge')
  const fields = page.locator('.scan-fields [aria-pressed=true]')
  await page.locator('[data-apply]').waitFor()
  assert.deepEqual(await fields.locator('small').allTextContents(),['Crest','Item 1','Item 2'])
  await page.locator('[data-self]').tap()
  await page.locator('[data-apply]').tap()
  const me = (await saved()).players[0]
  assert.equal(me.hero,'shinbi')
  assert.equal(me.crest,'obelisk')
  assert.deepEqual(me.items,['spirit-of-amir','golems-gift','','','',''])
  assert.deepEqual(errors,[])
})

test('rescan shows only changes and keeps a hidden enemy and any unchecked swap',async t=>{
  const {page,errors,saved,upload} = await scanFixture(t,320)
  const scan = page.locator('[data-scan]')
  const apply = page.locator('[data-apply]')
  const rows = page.locator('[data-scan-row]')
  const fields = rows.locator('[data-field]')
  const review = async name => {
    await upload(name)
    await page.locator('[data-retry]').waitFor()
  }
  await scan.tap()
  await review('original')
  await page.locator('[data-self]').tap()
  await apply.tap()
  const original = await saved()
  const enemy = original.players.findIndex(p=>p.hero==='riktor')
  assert.ok(enemy>=5)
  assert.equal(original.players[enemy].items[0],'elafrost')
  assert.deepEqual(original.players[0].items.filter(Boolean),['solaris','sky-splitter'])
  await scan.tap()
  await review('original')
  assert.match(await page.locator('#dialog').innerText(),/No changes/)
  assert.equal(await rows.count(),0)
  await page.locator('.scan-slots summary').tap()
  assert.equal(await page.locator('.scan-slots [aria-label^="Item 1 ·"]').count(),2)
  assert.ok(await page.locator('.scan-slots').evaluate(el=>el.scrollWidth<=el.clientWidth))
  await page.locator('.scan-slots summary').tap()
  await page.locator('[data-retry]').tap()
  await review('swap')
  assert.equal(await rows.count(),1)
  assert.equal(await fields.count(),2)
  assert.doesNotMatch(await rows.innerText(),/Riktor|Sky Splitter/)
  assert.match(await rows.innerText(),/Marksman.*Sharpshooter/s)
  const swap = fields.filter({hasText:'Imperator'})
  assert.match(await swap.innerText(),/Solaris/)
  await swap.tap()
  await apply.tap()
  const upgraded = (await saved()).players[0]
  assert.equal(upgraded.crest,'sharpshooter-crest')
  assert.deepEqual(upgraded.items,original.players[0].items)
  await scan.tap()
  await review('swap')
  assert.equal(await fields.count(),1)
  await apply.tap()
  const swapped = await saved()
  assert.deepEqual(swapped.players[0].items.filter(Boolean),['imperator','sky-splitter'])
  await scan.tap()
  await review('sale')
  assert.equal(await fields.count(),2)
  assert.match(await rows.innerText(),/Sharpshooter.*Liberator/s)
  assert.match(await rows.innerText(),/Sold Imperator/)
  assert.deepEqual(await saved(),swapped)
  await apply.tap()
  const sold = await saved()
  assert.deepEqual(sold.players[0].items.filter(Boolean),['sky-splitter'])
  assert.equal(sold.players[0].crest,'liberator')
  assert.deepEqual(sold.players[enemy],original.players[enemy])
  await page.locator('#status button').tap()
  assert.deepEqual(await saved(),swapped)
  assert.deepEqual(errors,[])
})

test('Court of Roses explains a locked spell, searchable gaps and actual ally protection',async t=>{
  const {roseMatch}=await import('./rose-match.js')
  const {encodeMatch}=await import('../share.js')
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{hasTouch:true,isMobile:true,viewport:{width:390,height:844}})
  await page.goto(`${base}?m=${await encodeMatch(roseMatch())}`)
  const arrows=page.locator('.simulated.aid[data-from="9"]')
  assert.match(await page.locator('[data-fighter="9"]').innerText(),/Support/)
  assert.match(await page.locator('[data-fighter="8"]').innerText(),/Carry/)
  const report=page.locator('.barrier-report')
  await report.filter({hasText:'Iron Rose unlearned'}).waitFor({timeout:60000})
  assert.equal(await arrows.count(),0)
  const gaps=page.locator('[data-fight-gaps]')
  await gaps.locator(':scope > summary').tap()
  const adele=gaps.locator('details').filter({hasText:'Enemy 5 · Adele'})
  await adele.locator('summary').tap()
  assert.match(await adele.innerText(),/Court of Roses · Partial/)
  assert.match(await adele.innerText(),/nearest eligible ally/)
  await gaps.locator('[data-do=coverage]').tap()
  const query=page.getByRole('searchbox',{name:'Search simulation coverage'})
  await query.fill('court rose Adele')
  const results=page.locator('[data-coverage-row]:visible')
  async function checkResult(pattern){
    assert.equal(await results.count(),1)
    await results.locator('p').first().waitFor()
    assert.match(await results.textContent(),pattern)
  }
  assert.equal(await results.count(),2)
  await page.locator('[data-coverage-summary]').tap()
  await page.locator('[data-coverage-type=augment]').tap()
  await checkResult(/75% damage/)
  await page.locator('[data-coverage-status=unmodeled]').tap()
  assert.equal(await results.count(),0)
  await page.locator('[data-coverage-status=partial]').tap()
  assert.equal(await results.count(),1)
  await page.locator('[data-coverage-status=source]').tap()
  await checkResult(/Source gap/)
  for(const [width,height] of [[320,740],[844,390],[390,844]]){
    await page.setViewportSize({width,height})
    assert.ok(await page.locator('#dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  }
  await page.locator('#dialog [data-do=close]').tap()
  const choices=page.locator('[data-loadout="9"]')
  if(!(await choices.evaluate(el=>el.open))) await choices.locator(':scope > summary').tap()
  const scope=choices.locator('[data-effect="court-of-roses"]')
  await scope.locator('summary').tap()
  assert.match(await scope.innerText(),/no distance limit between allies/)
  async function setRank(value, expected){
    await page.locator('[data-view="Heroes"]').tap()
    const field=page.locator('[data-rank="secondary"]')
    assert.equal(await field.getAttribute("value"),expected)
    await field.tap()
    await page.locator(`.choice-sheet [data-option="${value}"]`).tap()
    await page.locator('[data-view="In game"]').tap()
  }
  await setRank('1','auto')
  await report.filter({hasText:'Nearest ally protected'}).waitFor({timeout:60000})
  assert.ok(await arrows.count()>0)
  await setRank('auto','1')
  await report.filter({hasText:'Iron Rose unlearned'}).waitFor({timeout:60000})
  assert.equal(await arrows.count(),0)
  await page.locator('#help').tap()
  await page.locator('#dialog [data-do=coverage]').tap()
  await query.fill('Queen’s Garden sources differ')
  await checkResult(/120\/95\/75s/)
  assert.deepEqual(errors,[])
})

test('the source gaps link opens the filtered catalogue without starting a match',async t=>{
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{viewport:{width:320,height:740}})
  await page.goto(`${base}#coverage/source`)
  await page.locator('[data-coverage-summary]').waitFor()
  assert.equal(await page.locator('[data-coverage-summary]').textContent(),'Source gaps')
  assert.ok(await page.locator('[data-source-gap]:visible').count()>0)
  assert.equal(await page.locator('[data-coverage-row]:not([data-source-gap]):visible').count(),0)
  await page.locator('#dialog [data-do=close]').click()
  assert.equal(await page.locator('[data-view="Draft"]').getAttribute('aria-pressed'),'true')
  assert.deepEqual(errors,[])
})

test('Bayle’s scoreboard lane follows him into the editor and fight, including both ends of each arrow',async t=>{
  const {laneMatch}=await import('./lane-match.js')
  const {encodeMatch}=await import('../share.js')
  const m=laneMatch()
  // Start with the misplaced opponent. The manual swap must win.
  m.players[5].role='Jungle'
  m.players[6].role=''
  m.fight.expanded=true
  m.fight.group={seats:m.players.map((_,i)=>i),edit:1,plans:{1:{target:5},4:{aid:1}}}
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{hasTouch:true,isMobile:true,viewport:{width:390,height:844}})
  await page.goto(`${base}?m=${await encodeMatch(m)}`)
  const role=page.locator('[data-score-role]')
  const person=id=>page.locator(`.lane-person[data-seat="${id}"]`)
  const face=id=>person(id).locator('.lane-face')
  const board=page.locator('.lineup-board')
  const verify=async (allies,enemies=[5,6,7,9,8])=>{
    const order=[allies,enemies]
    const lanes=['Offlane','Jungle','Midlane','Support','Carry']
    await board.waitFor()
    for(const [side,seats] of order.entries()){
      const players=page.locator(`.lane-player[data-side="${side}"] .lane-person`)
      assert.deepEqual(await players.evaluateAll(nodes=>nodes.map(el=>Number(el.dataset.seat))),seats)
      const fighters=board.locator('.fighter-stack').nth(side).locator('[data-fighter]')
      assert.deepEqual(await fighters.evaluateAll(nodes=>nodes.map(el=>Number(el.dataset.fighter))),seats)
      const names=await fighters.allInnerTexts()
      for(const [i,text] of names.entries()){
        assert.ok(text.includes(lanes[i]),text)
        assert.doesNotMatch(text,/Role open|Unknown/i)
      }
    }
    // A correct seat ID on a path still allows its tip to point at the wrong row.
    for(const [from,to,kind] of [[1,5,'from-ally'],[4,1,'aid']]){
      const arrow=board.locator(`path.preferred.${kind}[data-from="${from}"][data-to="${to}"]`)
      const anchored=await arrow.evaluate(path=>{
        const within=(seat,distance)=>{
          const card=document.querySelector(`[data-fighter="${seat}"]`).getBoundingClientRect()
          const {y}=path.getPointAtLength(distance).matrixTransform(path.getScreenCTM())
          return y>=card.top && y<=card.bottom
        }
        return within(path.dataset.from,0) && within(path.dataset.to,path.getTotalLength())
      })
      assert.ok(anchored,`Arrow ${from} → ${to} missed its fighters`)
    }
  }
  assert.match(await role.innerText(),/Jungle/)
  await verify([0,1,2,4,3],[6,5,7,9,8])
  await page.evaluate(()=>document.fonts.ready)
  const swipe=engine==='chromium'?await touchSwipe(page):null
  const drag=async (from,to)=>{
    await page.locator('.scoreboard').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    if(swipe) await swipe(await midpoint(from),await midpoint(to))
    else await from.dragTo(to)
  }
  // The finger can drift into the gutter as it lifts off a highlighted row.
  await page.locator('.scoreboard').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
  const a=await midpoint(face(5))
  const b=await midpoint(face(6))
  const top=await person(5).evaluate(el=>el.parentElement.getBoundingClientRect().top)
  const bottom=await person(6).evaluate(el=>el.parentElement.getBoundingClientRect().bottom)
  const gap={x:b.x,y:Math.round((top+bottom)/2)}
  assert.ok(gap.y>bottom && gap.y<top)
  const highlighted=page.locator('.lane-player.swap-target [data-seat="6"]')
  if(swipe){
    const client=await page.context().newCDPSession(page)
    const send=(type,touchPoints)=>client.send('Input.dispatchTouchEvent',{type,touchPoints})
    await send('touchStart',[a])
    await send('touchMove',[b])
    await highlighted.waitFor()
    await send('touchMove',[gap])
    await send('touchEnd',[])
  }else{
    await page.mouse.move(a.x,a.y)
    await page.mouse.down()
    await page.mouse.move(b.x,b.y)
    await highlighted.waitFor()
    await page.mouse.move(gap.x,gap.y)
    await page.mouse.up()
  }
  assert.equal(await role.getAttribute('value'),'Offlane')
  await verify([0,1,2,4,3])
  for(const seat of [5,6]) assert.equal(await person(seat).locator('.guessed').count(),0)
  await drag(face(4),face(1))
  await verify([0,4,2,1,3])
  assert.equal(await role.getAttribute('value'),'Jungle')
  await page.reload()
  await verify([0,4,2,1,3])
  assert.equal(await role.getAttribute('value'),'Jungle')
  await person(1).tap()
  assert.equal(await role.getAttribute('value'),'Support')
  // The center label can confirm a suggestion without moving a teammate.
  const carry=page.locator('.lane-label[data-lane="Carry"]')
  assert.equal(await person(3).locator('.guessed').count(),1)
  await drag(face(3),carry)
  assert.equal(await role.getAttribute('value'),'Carry')
  assert.equal(await person(3).locator('.guessed').count(),0)
  assert.equal(await person(7).locator('.guessed').count(),1)
  await drag(face(1),face(4))
  await page.locator('[data-group-preset="auto"]').click()
  const checkPair=async (seat,roleName,opponents)=>{
    await page.locator('.scoreboard').evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
    await person(seat).tap()
    await page.locator(`.lane-person[data-seat="${seat}"][aria-pressed="true"]`).waitFor()
    assert.equal(await role.getAttribute('value'),roleName)
    await readyFight(page)
    assert.match(await page.locator('[data-duel-odds]').innerText(),opponents)
  }
  await checkPair(5,'Offlane',/Murdock[\s\S]*Akeron/i)
  await checkPair(1,'Jungle',/Bayle[\s\S]*Boris/i)
  assert.deepEqual(errors,[])
})
test('selected hero plans stay separate from confirmed gear and other players',async t=>{
  const {laneMatch}=await import('./lane-match.js')
  const {encodeMatch}=await import('../share.js')
  const m=laneMatch()
  m.active=6
  m.players[6].hero='grux'
  m.players[6].items[1]='stonewall'
  m.players[0].items[0]='sky-splitter'
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{hasTouch:true,isMobile:true,viewport:{width:353,height:768}})
  await page.goto(`${base}?m=${await encodeMatch(m)}`)
  const role=(name)=>page.getByRole('button',{name,exact:true})
  const plan=page.locator('[data-do=plan]')
  const overview=page.locator('.plan-content')
  const slot=n=>page.locator(`[data-slot="${n}"]`)
  const check=async label=>{
    await page.evaluate(()=>document.fonts.ready)
    if(process.env.SNAPSHOTS) await page.screenshot({path:join(process.env.SNAPSHOTS,`plan-${label}.png`)})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
    if(await overview.count()) assert.ok(await overview.evaluate(el=>el.scrollWidth<=el.clientWidth))
    assert.deepEqual(errors,[])
  }
  assert.equal(await role('Show explanations').getAttribute('aria-pressed'),'true')
  assert.match(await page.locator('.suggest h2').innerText(),/Grux/i)
  await page.locator('.equipment').evaluate(node=>node.scrollIntoView())
  await check('editor')
  await plan.tap()
  await overview.waitFor()
  assert.equal(await page.locator('.plan-item').count(),6)
  assert.equal(await page.locator('.plan-choice').count(),5)
  assert.match(await page.locator('.plan-item').nth(1).innerText(),/Stonewall\s*Recorded/)
  await check('expanded')
  assert.match(await overview.innerText(),/Quick plan.*No simulation yet/)
  const profile=role('Build profile')
  assert.equal(await profile.getAttribute('value'),'fit')
  const before=await page.locator('.plan-item b').allTextContents()
  await role('Find best build').tap()
  await profile.tap()
  const choices=page.locator('dialog.choice-sheet[open]')
  assert.deepEqual(await choices.locator('[data-option]').allTextContents(),
    ['Hero fit','Overpower enemy','Burst damage','Sustain','Survive burst'])
  await choices.locator('[data-option=overpower]').tap()
  await choices.waitFor({state:'hidden'})
  await overview.waitFor()
  assert.equal(await profile.getAttribute('value'),'overpower')
  assert.notDeepEqual(await page.locator('.plan-item b').allTextContents(),before)
  assert.equal(await page.locator('.plan-scores, [data-plan-progress] progress').count(),0)
  assert.match(await page.locator('.plan-item').nth(1).innerText(),/Stonewall\s*Recorded/)
  await check('overpower')
  await role('Find best build').tap()
  await page.locator('.plan-scores').waitFor({timeout:60000})
  await check('scored')
  assert.match(await page.locator('.plan-showing').innerText(),/Recommended build/)
  const outcome=await page.locator('.plan-wins b').innerText()
  assert.match(outcome,/^\d+\/\d+ → \d+\/\d+$/)
  const best=await page.locator('.plan-item b').allTextContents()
  const compare=page.locator('.plan-compare summary')
  await compare.tap()
  const alternative=page.locator('[data-preview][aria-pressed=false]').first()
  assert.equal(await page.locator('[data-preview][aria-pressed=true]').count(),1)
  assert.match(await alternative.innerText(),/\d+\/\d+ wins/)
  const id=await alternative.getAttribute('data-preview')
  const altItems=await alternative.getAttribute('aria-description')
  await check('comparisons')
  await alternative.tap()
  assert.match(await page.locator('.plan-showing').innerText(),/Preview/)
  assert.equal(await page.locator('.plan-wins b').innerText(),outcome)
  assert.equal((await page.locator('.plan-item > div > b').allTextContents()).map(s=>s.split(' · ')[1]).join(', '),altItems)
  assert.match(await page.locator('.plan-item').nth(1).innerText(),/Stonewall\s*Recorded/)
  await check('preview')
  await role('Back to best').tap()
  assert.deepEqual(await page.locator('.plan-item b').allTextContents(),best)
  await compare.tap()
  await page.locator(`[data-preview="${id}"]`).tap()
  const preview=await page.locator('.plan-item b').allTextContents()
  await role('Fill gaps').tap()
  await page.locator('.equipment [data-planned]').first().waitFor()
  assert.equal(await page.locator('.equipment .gear [data-planned]').count(),5)
  assert.equal(await slot(1).getAttribute('aria-label'),'Item 2 · Stonewall')
  assert.equal(await page.locator('[data-record="0"] .art.proposal').count(),0)
  await role('Show explanations').tap()
  assert.equal(await role('Show explanations').getAttribute('aria-pressed'),'false')
  await page.reload()
  await page.locator('.equipment').waitFor()
  assert.equal(await role('Show explanations').getAttribute('aria-pressed'),'false')
  assert.equal(await page.locator('.equipment .gear [data-planned]').count(),5)
  await page.locator('.equipment').evaluate(node=>node.scrollIntoView())
  await check('compact')
  await page.locator('[data-record="6"] > span').first().tap()
  await page.locator('[data-confirm-item]').tap()
  await page.locator('#dialog').waitFor({state:'hidden'})
  assert.equal(await page.locator('.equipment .gear [data-planned]').count(),4)
  await plan.tap()
  await overview.waitFor()
  assert.deepEqual(await page.locator('.plan-item b').allTextContents(),preview)
  assert.equal(await profile.getAttribute('value'),'overpower')
  await check('compact-plan')
  await role('Clear suggestions').tap()
  await page.locator('#dialog').waitFor({state:'hidden'})
  assert.equal(await page.locator('.equipment .gear [data-planned]').count(),0)
  assert.equal(await page.locator('[data-record="6"] .art').count(),2)
  const entry=page.locator('.suggest [data-details]').first()
  assert.equal(await entry.locator('.reason').isVisible(),false)
  await entry.tap()
  assert.equal(await page.locator('[data-record="6"] .art').count(),3)
  assert.equal(await page.locator('[data-record="0"] .art').count(),1)
  await page.locator('#status button').tap()
  assert.equal(await page.locator('[data-record="6"] .art').count(),2)
  await plan.tap()
  await overview.waitFor()
  await page.setViewportSize({width:768,height:353})
  await check('landscape')
  await role('Draft only').tap()
  assert.equal(await page.locator('.loadout .progress').innerText(),'Ready')
  assert.equal(await page.locator('[data-record="6"] .art').count(),2)
  await role('Heroes').tap()
  await role('Test build').tap()
  await plan.tap()
  await overview.waitFor()
  assert.equal(await profile.getAttribute('value'),'fit')
  await role('Items only').tap()
  assert.equal(await page.locator('.gear [data-planned]').count(),6)
  await role('You').tap()
  assert.equal(await slot(0).getAttribute('aria-label'),'Item 1 · Sky Splitter')
  assert.equal(await page.locator('.gear [data-planned]').count(),0)
  assert.deepEqual(errors,[])
})

test('compact Wraith estimates show sampling and let players replace the Midlane opener',async t=>{
  const {encodeMatch}=await import('../share.js')
  const {newMatch,player}=await import('../match.js')
  const m=newMatch()
  m.view='In game'
  m.role='Midlane'
  m.explain=false
  m.players[0]=player('wraith')
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{viewport:{width:320,height:740},hasTouch:true,isMobile:true})
  await page.goto(`${base}?m=${await encodeMatch(m)}`)
  const warning=page.locator('[data-completeness]').filter({hasText:'Low confidence · 9 heroes sampled'})
  await warning.waitFor({timeout:60000})
  const card=page.locator('.fight > summary')
  assert.equal(await card.evaluate(node=>node.scrollWidth<=node.clientWidth),true)
  if (process.env.SNAPSHOTS) await card.screenshot({path:join(process.env.SNAPSHOTS,'wraith-confidence.png')})
  const choose=async(selector,value)=>{
    await page.locator(selector).tap()
    await page.locator(`.choice-sheet [data-option="${value}"]`).tap()
  }
  await choose('[data-potion]','divine-1')
  await page.locator('.fight > summary').tap()
  await page.locator('[data-fight="peak"]').check()
  assert.match(await page.locator('[data-potion]').getAttribute('data-options'),/260 HP.*120 mana/)
  await page.locator('[data-fight="peak"]').uncheck()
  await page.locator('[data-view="Heroes"]').tap()
  const auto=page.locator('.skill-order')
  await auto.locator('summary').tap()
  assert.match(await auto.innerText(),/Auto order · Midlane/)
  assert.match(await auto.innerText(),/Knock, Knock!\s+1 · 4 · 5 · 7 · 9/)
  const shot=page.locator('[data-rank="alternative"]')
  assert.match(await shot.innerText(),/Auto · 1/)
  if(process.env.SNAPSHOTS) await auto.screenshot({path:join(process.env.SNAPSHOTS,'wraith-order.png')})
  await choose('[data-rank="primary"]','1')
  await page.reload()
  assert.equal(await page.locator('[data-rank="primary"]').getAttribute('value'),'1')
  assert.match(await shot.innerText(),/Auto · –/)
  await choose('[data-rank="primary"]','auto')
  assert.match(await shot.innerText(),/Auto · 1/)
  await page.locator('[data-view="In game"]').tap()
  assert.equal(await page.locator('[data-potion]').getAttribute('value'),'divine-1')
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  assert.deepEqual(errors,[])
})

test('phone report shows landed crits and per-ability item refunds', async t=>{
  const {encodeMatch}=await import('../share.js')
  const {newMatch,player}=await import('../match.js')
  const m=newMatch()
  m.view='In game'
  m.fight.expanded=true
  m.fight.group={seats:[0,5],plans:{}}
  m.players[0]={...player('kira'),role:'Carry',level:18,items:['ashbringer','solaris','imperator','','','']}
  m.players[5]={...player('steel'),role:'Offlane',level:18}
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{viewport:{width:320,height:740},hasTouch:true,isMobile:true})
  await page.goto(`${base}?m=${await encodeMatch(m)}`)
  await readyFight(page)
  await page.locator('.fighter-results > summary').tap()
  const report=page.locator('.fighter-result').first().locator('.gear-results')
  await report.locator('summary').tap()
  assert.match(await report.innerText(),/Basic crits.*Imperator.*Mercy\s+[\d.]+s · [\d.]+ casts?/s)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  if (process.env.SNAPSHOTS) await report.screenshot({path:join(process.env.SNAPSHOTS,'gear-details.png')})
  assert.deepEqual(errors,[])
})

test('phone report shows timed combos and keeps the selected tower on reload',async t=>{
  const {encodeMatch}=await import('../share.js')
  const {newMatch,player}=await import('../match.js')
  const m=newMatch()
  m.view='In game'
  m.fight.expanded=true
  m.fight.group={seats:[0,5],plans:{}}
  m.players[0]={...player('lt-belica'),role:'Midlane',level:18}
  m.players[5]={...player('wukong'),role:'Offlane',level:18}
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{viewport:{width:320,height:740},hasTouch:true,isMobile:true})
  await page.goto(`${base}?m=${await encodeMatch(m)}`)
  await readyFight(page)
  const terrain=page.locator('[data-fight=terrain]')
  await terrain.tap()
  await page.locator('dialog.choice-sheet[open] [data-option="enemy-tower"]').tap()
  await readyFight(page)
  await page.reload()
  await readyFight(page)
  assert.match(await terrain.innerText(),/Enemy outer tower/)
  await page.locator('.fighter-results > summary').tap()
  const openers=page.locator('.fighter-result .opening-casts')
  assert.equal(await openers.count(),2)
  for(const entry of await openers.all()) await entry.locator('summary').tap()
  assert.match(await openers.first().innerText(),/Void Drone.*\d\.\ds/s)
  assert.match(await openers.last().innerText(),/Body|Spirit/)
  assert.match(await page.locator('.fighter-result').first().innerText(),/Tower ·/)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  if (process.env.SNAPSHOTS) await page.locator('.fighter-results').screenshot({path:join(process.env.SNAPSHOTS,'tower-combos.png')})
  assert.deepEqual(errors,[])
})

for (const hero of ['eden','wukong']) test(`${hero} can lock both stances and reset Auto`,async t=>{
  const browser=await driver.launch()
  t.after(()=>browser.close())
  const errors=[]
  const page=await fixturePage(browser,errors,{viewport:{width:320,height:740},hasTouch:true,isMobile:true})
  await page.goto(`${base}#heroes/${hero}`)
  const selector=page.getByRole('button',{name:'Combat stance'})
  assert.equal(await selector.getAttribute('value'),'auto')
  for(const id of ['1','0','auto']) {
    await selector.tap()
    await page.locator(`.choice-sheet [data-option="${id}"]`).tap()
    assert.equal(await selector.getAttribute('value'),id)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
    await page.reload()
    assert.equal(await selector.getAttribute('value'),id)
  }
  assert.deepEqual(errors,[])
})
