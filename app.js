import {controlsSheet, isLayout, syncLayout} from './controls.js'
import {showSaves} from './saved-view.js'
import {inspectBuildIcon} from './build-icons.js'
import {buildSource, useBuild} from './saved-builds.js'
import {showPlan} from './build-dialog.js'
import {adviceSeat,scanBase,mergeScan,recorded} from './build-context.js'
import {syncPlanned} from './planned.js'
import {coverageDialog, bindCoverage} from './coverage-view.js'
import {lanes,laneSeats} from './lanes.js'
import {placeInLane} from './lane-edit.js'
import {assignLink,changeGroup} from './lineup.js'
import {boardContents,lineupSize,nameAt} from './lineup-view.js'
import {bindAim} from './aim.js'
import {bindItemDrag} from './item-drag.js'
import {reorderItems} from './item-order.js'
import {bindPickDrag} from './pick-drag.js'
import {swapPicks} from './ranked.js'
import {fetchForm, currentForm} from './ranked-form.js'
import {heroPicks} from './counter-picks.js'
import {canDirectAid} from './combat-effects.js'
import {duelSeats} from './fight-profile.js'
import {changeObjective} from './objectives-view.js'
import {encodeMatch,decodeMatch} from './share.js'
import {watchForUpdates} from './update.js'
import {bindRoundNotice, watchRounds} from './tournament-notice.js'
import {refreshFight,changeFight} from './fight-client.js'
import './choice-sheet.js'
import {assembly} from './recipes.js'
import {nextEmpty,quickStatus,quickEdit,quickMove,quickRecord,syncTiles,teamSeat,undoEdit} from './quick-shop.js'
import {against} from './targets-view.js'
import {changeChoice,prune} from './loadout.js'
import {catalog, newMatch, restore, roles, mirrors, player, owner, selectedSeat, conflicts} from './match.js'
import {render, toolbar, picker, results, dialogHead, details, itemPicks} from './view.js'
import {abilityChanges} from './ability-view.js'
import {showHistory} from './history.js'
import { replaced } from './stats.js'
import {readShop,rememberShop,shopFor,clearShopQuery,isGoal} from './shop.js'
import {icon} from './icons.js'
import {createGallery,isIconRoute} from './gallery.js'
import { preview } from './stats-view.js'

const app = document.querySelector('#app')
const main = app.querySelector('main')
const footer = document.querySelector('footer')
const dialog = document.querySelector('#dialog')
const status = document.querySelector('#status')
const storageKey = 'pred-matchup-v1'
let db, match, target, focusAfterClose, timer, roundUpdates
let revision=0,ready=false,stored=false,linkTimer
const builds = document.querySelector('#builds')
const share = document.querySelector('#share')
const explain = document.querySelector('#explain')
function explanationMode(){
  document.body.classList.toggle('compact',!match.explain)
  explain.setAttribute('aria-pressed',String(match.explain))
  explain.title=match.explain?'Hide explanations':'Show explanations'
}
explain.onclick=()=>{
  if (!match) return
  match.explain=!match.explain
  explanationMode()
  save()
  notify(match.explain?'Explanations on':'Explanations off')
}

document.querySelectorAll('[data-icon]').forEach(node => {
  node.innerHTML = icon(node.dataset.icon, node.closest('footer') ? 13 : 20)
})
document.addEventListener('error', event => {
  if (event.target.matches?.('.art img')) event.target.hidden = true
}, true)

function notify(message) {
  clearTimeout(timer)
  status.textContent = message
  timer = setTimeout(() => { status.textContent = '' }, 2500)
}

function offerUndo(message,restorePrevious) {
  notify(message)
  clearTimeout(timer)
  const undo = document.createElement('button')
  undo.textContent = 'Undo'
  undo.onclick = restorePrevious
  status.append(undo)
  timer = setTimeout(()=>{status.textContent=''},5000)
}

async function startScan() {
  target = null
  open(`${dialogHead('Scan scoreboard')}<p class="scan-intro">Loading scanner…</p>`,true)
  try {
    const {scanDialog} = await import('./scan-view.js')
    if (!dialog.open || !dialog.querySelector('.scan-intro')) return
    scanDialog(dialog,open,db,scanBase(db,match),(next,count)=>{
      const previous=match
      match=mergeScan(db,previous,next)
      update('', '[data-scan]')
      const imported=revision
      offerUndo(`Updated ${count} ${count===1?'hero':'heroes'}`,()=>{
        if (revision!==imported) return notify('Match has changed')
        match=previous
        update('Scan undone','[data-scan]')
      })
    })
  } catch {
    if (dialog.open) open(`${dialogHead('Scan scoreboard')}<p class="scan-intro">Could not load the scanner. Check your connection and try again.</p>`)
  }
}

// Icons has its own tab and navigation history. It never replaces the
// active player or the view encoded in a shared match.
let gallery, previousPage
const inIcons = () => gallery?.root.isConnected
function openIcons(options) {
  if (!inIcons()) {
    const content = document.createDocumentFragment()
    previousPage = {content, top:window.scrollY, view:match.view}
    content.append(...main.childNodes)
  }
  gallery ??= createGallery(db)
  // The results pane is the only scrolling surface on the Icons tab.
  gallery.root.querySelector('.icon-results').append(footer)
  app.querySelector('.toolbar').innerHTML = toolbar(match, 'Icons')
  gallery.mount(main,options)
  if (options?.push) app.querySelector('[data-view="Icons"]').focus({preventScroll:true})
}
function leaveIcons(view, push) {
  gallery.leave(push)
  app.after(footer)
  if (push) {
    const url = new URL(location.href)
    url.hash = match.view==='Heroes' ? 'heroes' : ''
    history.pushState(null,'',url)
  }
  const previous = previousPage
  previousPage = null
  if (view!==match.view) return
  if (previous?.view === view) {
    app.querySelector('.toolbar').innerHTML = toolbar(match)
    main.replaceChildren(previous.content)
    refreshFight(db,match)
    window.scrollTo(0,previous.top)
  } else draw()
  app.querySelector(`[data-view="${view}"]`).focus({preventScroll:true})
}

function draw(focus, recent) {
  explanationMode()
  if (inIcons()) {
    previousPage = null
    app.querySelector('.toolbar').innerHTML = toolbar(match,'Icons')
    if (focus) app.querySelector(focus)?.focus({preventScroll:true})
    return
  }
  // Simulation reports arrive asynchronously. Preserve their open state
  // across a complete redraw and any further edits before the worker replies.
  const reports = ['[data-selected-result]', '[data-fight-summary]'].filter(selector => {
    const node=app.querySelector(selector)
    return node?.hasAttribute('data-reopen') || node?.querySelector('details[open]')
  })
  app.querySelector('.toolbar').innerHTML = toolbar(match)
  main.innerHTML = render(db, match, recent)
  for(const selector of reports) app.querySelector(selector)?.setAttribute('data-reopen','')
  refreshFight(db,match)
  const member = app.querySelector('[data-member][aria-pressed=true]')
  if (member) member.parentElement.scrollLeft = member.offsetLeft - member.parentElement.offsetLeft - 8
  if (focus) app.querySelector(focus)?.focus({preventScroll: true})
}

function matchURL(value, includeIcons = inIcons()) {
  const url=new URL(location.href)
  if (value) url.searchParams.set('m',value)
  else url.searchParams.delete('m')
  if (!includeIcons) url.hash=match.view==='Heroes'?'heroes':''
  return url.href
}

// Keep bookmarked links immutable. Superseded compression jobs never win a race.
function save() {
  for(const p of [...match.players,match.trial]) if(p.planned) syncPlanned(p)
  const current=++revision
  ready=false
  try { localStorage.setItem(storageKey,JSON.stringify(match));stored=true }
  catch { stored=false;notify('Storage unavailable. Save the match link before leaving.') }
  // A reload before compression finishes reads local storage. Sync the view
  // immediately so an old #heroes address cannot override a newer Draft.
  clearTimeout(linkTimer)
  const pendingURL = matchURL()
  if (stored && location.href !== pendingURL) {
    try { history.replaceState(history.state,'',pendingURL) }
    catch { /* Retry once the input settles. */ }
  }
  linkTimer=setTimeout(()=>writeLink(current),180)
}

async function writeLink(current) {
  try {
    const encoded=await encodeMatch(match)
    if(current!==revision) return
    showURL(matchURL(encoded))
  } catch {
    if(current===revision) notify(stored?'Saved on this device. Could not update the link.':'Could not save this match.')
  }
}

function showURL(url) {
  if (url!==location.href) history.replaceState(history.state,'',url)
  ready=true
}

function loadSaved(next,label){
  if (inIcons()) leaveIcons(null,true)
  const previous=match
  match=next
  update('', '#builds')
  window.scrollTo(0,0)
  const applied=revision
  offerUndo(label,()=>{
    if (revision!==applied) return notify('Match has changed')
    if (inIcons()) leaveIcons(null,true)
    match=previous
    update('Restored previous match','#builds')
    window.scrollTo(0,0)
  })
}

async function startBuildPhoto() {
  target=null
  focusAfterClose=null
  open(`${dialogHead('Scan build')}<p class="scan-loading">Loading scanner…</p>`)
  try {
    const {showBuildPhoto}=await import('./build-photo.js')
    if(!dialog.open || !dialog.querySelector('.scan-loading'))return
    showBuildPhoto(db,buildSource(db,match)?.data,dialog,open,dialogHead,(p,edit)=>reviewBuild({kind:'build',data:p,goal:'fit'},edit,'Edit items'))
  } catch {
    if(dialog.open && dialog.querySelector('.scan-loading')) open(`${dialogHead('Scan build')}<p class="info">Could not open the scanner. Check your connection.</p>`)
  }
}

async function reviewBuild(record, back, backLabel){
  open(`${dialogHead('Build rating')}<p class="rate-loading">Loading comparison…</p>`)
  try {
    const {showBuildReview}=await import('./build-review.js')
    if (!dialog.open || !dialog.querySelector('.rate-loading')) return
    showBuildReview(db,match,record,dialog,open,dialogHead,back,
      ()=>loadSaved(useBuild(match,record,true),'Test build loaded'),backLabel)
  } catch {
    if(dialog.open && dialog.querySelector('.rate-loading')) open(`${dialogHead('Build rating')}<p class="info">Could not open the comparison. Check your connection.</p>`)
  }
}

function openSaves(viewRounds=false){
  target=null
  focusAfterClose=null
  showSaves(db,match,dialog,open,dialogHead,loadSaved,startBuildPhoto,reviewBuild,roundUpdates,viewRounds)
}
builds.onclick=()=>openSaves()

share.onclick=async()=>{
  const number=revision
  try{
    const url=matchURL(await encodeMatch(match),false)
    if (number!==revision || dialog.open) return
    try { if (!inIcons()) showURL(url) } catch { /* The full URL can still be copied. */ }
    open(`${dialogHead('Share match')}<div class="info"><p>Bookmark this link or send it to someone. It captures the current match, test build and fight settings, including saved shop searches.</p>
    <input id="share-link" aria-label="Match link" type="url" readonly>
    <div class="share-action"><button class="primary" data-do="copy">Copy link</button>
    ${navigator.share ? '<button class="secondary" data-do="share">Share…</button>' : ''}</div>
    <p id="copy-status" role="status"></p></div>`)
    const field=dialog.querySelector('#share-link')
    field.value=url
    field.onclick=()=>field.select()
  }catch{
    if (number!==revision || dialog.open) return
    open(`${dialogHead('Link unavailable')}<div class="info"><p>This match could not fit in a shareable link. No settings have been removed. Try clearing unused shop filters.</p></div>`)
  }
}

async function shareLink(native) {
  const field=dialog.querySelector('#share-link')
  const message=dialog.querySelector('#copy-status')
  try {
    if (native) return await navigator.share({title:'Pred Matchup',url:field.value})
    await navigator.clipboard.writeText(field.value)
    message.textContent='Link copied.'
  } catch(error) {
    if(error.name==='AbortError') return
    field.select()
    message.textContent='Use Copy on the selected link.'
  }
}

function update(message = '', focus = focusAfterClose, recent) {
  if (target?.type==='item') {
    target.dirty = false
    target.goalChanged = false
  }
  if (dialog.open) dialog.close()
  save()
  draw(focus, recent)
  if (message) notify(message)
  focusAfterClose = null
}

function open(html, wide = false) {
  dialog.classList.toggle('wide', wide)
  dialog.innerHTML = html
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}

function confirmChange(heading, message, action, confirm) {
  open(`${dialogHead(heading)}<div class="info"><p>${message}</p>
    <div class="actions"><button class="secondary" data-do="close">Cancel</button>
    <button class="primary" data-do="${action}">${confirm}</button></div></div>`)
}

function savePickerFilters(state) {
  const {type,seat} = target
  const previous = shopFor(match,type,seat).order
  if (previous !== state?.order && (isGoal(previous) || isGoal(state?.order))) target.goalChanged = true
  rememberShop(match,type,seat,state)
  save()
}

function filterResults(persist = true) {
  const box = dialog.querySelector('#options')
  const query = dialog.querySelector('#query').value
  const filter = dialog.querySelector('[data-filter][aria-pressed=true]')?.dataset.filter ?? 'All'
  const shop = readShop(dialog)
  if (persist && (target.type==='item' || target.type==='crest')) {
    if (target.type==='item') shop.tier=filter
    savePickerFilters({...shop,query})
  }
  box.innerHTML = results(db, match, target, query, filter,shop)
  if (target.fast) {
    syncTiles(box,db,match.players[target.seat],target.slot)
    dialog.querySelector('[data-quick-filter]').classList.toggle('filtered',!!(shop.bonus || shop.build || shop.order!=='fit'))
  }
  box.scrollTop = 0
}

function choose(type, seat, slot, single = false) {
  target = {type, seat, slot, single}
  if (type==='item' && match.view==='In game') {
    target.fast = true
    target.session = {}
  }
  focusAfterClose = type === 'browse' ? '[data-do="browse"]' : type === 'ban' ? `[data-ban="${seat}"]` :
    type === 'hero' ? `[data-seat="${seat}"]` : `[data-slot="${slot ?? type}"]`
  showPicker()
}

function showPicker() {
  open(picker(db, match, target), true)
  filterResults(false)
  // Keep the iPhone keyboard closed until the search field is tapped.
}

// Persist every tap, even if the device locks before the picker closes.
// Refresh the underlying scoreboard and simulation only when leaving the shop.
dialog.addEventListener('close', ()=>{
  if (dialog.open || target?.type!=='item') return
  const {dirty, seat, session, goalChanged} = target
  target = null
  if (dirty) draw(focusAfterClose, session?.[seat]?.at(-1)?.recent)
  else if (goalChanged) refreshSuggestions(null,true)
  focusAfterClose = null
})

function syncQuick(focus, clearQuery = false) {
  const {seat,slot} = target
  const {message,undoTitle,inventory} = quickStatus(db,match,target)
  dialog.querySelector('.quick-titlebar small').textContent = message
  dialog.querySelector('.quick-inventory').innerHTML = inventory
  const undo = dialog.querySelector('[data-undo-item]')
  undo.disabled = !undoTitle
  undo.title = undoTitle || 'Undo'
  dialog.querySelector('[data-quick-mode]').disabled = slot < 0
  const query = dialog.querySelector('#query')
  const reset = clearQuery && query.value
  if (reset) query.value=''
  if (reset || isGoal(shopFor(match,'item',seat).order)) filterResults(false)
  else syncTiles(dialog.querySelector('#options'),db,match.players[seat],slot)
  if (focus) dialog.querySelector(focus)?.focus({preventScroll:true})
}

function quickAction(data) {
  if (data.quickMode != null) {
    if (target.slot < 0) return
    target.fast = !target.fast
    showPicker()
    return dialog.querySelector('[data-quick-mode]').focus({preventScroll:true})
  }
  if (data.quickFilter != null) {
    target.filters = !target.filters
    dialog.querySelector('[data-quick-filter]').setAttribute('aria-expanded',target.filters)
    dialog.querySelector('#quick-filters').hidden = !target.filters
    return
  }
  if (data.quickSeat != null) {
    const seat = Number(data.quickSeat)
    if (seat===target.seat || !match.players[seat]) return
    match.active = target.seat = seat
    target.slot = nextEmpty(match.players[seat].items)
    target.dirty = true
    focusAfterClose = `[data-seat="${seat}"]`
    save()
    showPicker()
    return dialog.querySelector(`[data-quick-seat="${seat}"]`).focus({preventScroll:true})
  }
  if (data.quickSlot != null) {
    target.slot = Number(data.quickSlot)
    return syncQuick(`[data-quick-slot="${target.slot}"]`)
  }
  if (data.confirmItem != null) {
    const {slot}=target
    if(!quickRecord(db,match,target)) return
    if(target.single) return update('Item recorded',focusAfterClose)
    target.dirty=true
    save()
    return syncQuick(`[data-quick-slot="${slot}"]`)
  }
  if (data.undoItem != null) {
    if (!undoEdit(match,target)) return
  } else {
    if (data.value == null || !quickEdit(db,match,target,data.value,equip)) return
    if (data.value) clearShopQuery(match,'item',target.seat)
  }
  if (target.single && data.value != null) {
    const {seat,session} = target
    const hero = match.players[seat]
    const {items,conditions} = hero
    const edit = target
    const recent = session[seat].at(-1).recent
    update('',focusAfterClose,recent)
    offerUndo(recent.label,()=>{
      if (hero !== match.players[seat] || hero.items !== items || hero.conditions !== conditions) return notify('Build has changed')
      undoEdit(match,edit)
      update('Item change undone',`[data-record="${seat}"]`)
    })
    return
  }
  target.dirty = true
  save()
  syncQuick(null,!!data.value)
}

function chooseHero(seat, id) {
  const p = match.players[seat]
  if (p.hero && p.hero !== id && (p.crest || p.eternal || p.augment || p.items.some(Boolean))) {
    target = {seat, id}
    confirmChange('Clear this build?', 'Changing this hero will remove their draft choices, crest, stacks and items.', 'replace', 'Clear build')
    return
  }
  if (id && !p.hero && match.view==='In game') {
    const lane = app.querySelector(`[data-seat="${seat}"]`)?.closest('[data-lane]')?.dataset.lane
    placeInLane(match,seat,lane,db)
  }
  if (p.hero && p.hero !== id) match.players[seat] = {...player(id), role:id ? p.role : ''}
  else p.hero = id
  finishPick(seat,id)
}

function clearUnavailableGear(p) {
  if (p.hero!=='phase' || !p.items.includes('warp-stream')) return false
  p.items[p.items.indexOf('warp-stream')]=''
  return true
}

function finishPick(seat,id) {
  const removed = clearUnavailableGear(match.players[seat])
  const draft = match.view==='Draft'
  if (draft) match.draftSeat = id ? seat : Math.max(0,match.players.findIndex(row=>row.hero))
  update(removed ? 'Phase selected · Warp Stream unavailable' : id ? `${db.heroes.get(id).name} selected` : 'Hero removed', `[data-seat="${seat}"]`)
  if (draft && id && (!seat || match.mode!=='Ranked')) app.querySelector('[data-loadout]')?.scrollIntoView({block:'nearest'})
}

function equip(p, slot, id, consumed = []) {
  const old = slot === 'crest' ? p.crest : p.items[slot]
  const rows = preview(db, p, slot, id,undefined,consumed)
  const seat = p === match.trial ? 'trial' : match.players.indexOf(p)
  const skills = abilityChanges(db,against(db,match,seat),slot,id,undefined,consumed,match.layout)
  const name = key => db.items.get(key).name
  const label = consumed.length ? `${name(id)} assembled` : old && id ? `${name(old)} → ${name(id)}` : id ? `${name(id)} added` : `${name(old)} removed`
  Object.assign(p,replaced(p,slot,id,consumed))
  prune(db,p)
  return {label, rows, skills}
}

function assign(id) {
  const {type, seat, slot} = target
  if (type === 'hero') return chooseHero(seat, id)
  if (type === 'browse') {
    match.trying = true
    if (match.trial.hero !== id) {
      match.trial = recorded(db,match.trial)
      match.trial.ranks = {}
      match.trial.augment = ''
      match.trial.hero = id
      match.trial.role = ''
      prune(db,match.trial)
    }
    return update(clearUnavailableGear(match.trial) ? 'Warp Stream is unavailable to Phase' : '', '[data-do="browse"]')
  }
  const p = owner(match, seat)
  if (type === 'item' || type === 'crest') {
    if (id) clearShopQuery(match,type,seat)
    return update('', focusAfterClose, equip(p, slot ?? type, id))
  }
  if (type === 'ban') match.bans[seat] = id
  else {
    changeChoice(db,p,'eternal',id)
    return refreshBuild(focusAfterClose)
  }
  update()
}

function changeMode(mode) {
  delete match.showAll
  match.mode = mode
  if (mode !== 'Ranked') match.bans.fill('')
  update('', '#mode')
}

function help() {
  open(`${dialogHead('How to use Pred Matchup')}<div class="info">
    <button class="secondary" data-do="coverage">Simulation coverage</button>
    <h3>Ability buttons</h3>
    <p>Pick a hero and open Controls next to Find build or Review build. Choose PlayStation, Xbox or Keyboard to see the default buttons for that hero. The same buttons appear beside ability ranks and item comparisons. The game’s cast setting controls how an ability fires.</p>
    <h3>Icons</h3>
    <p>Search Icons by name, hero or effect. Use the tag button to show names, even with explanations off. Choose Stacking to find stack sources. Tap a recipe component to inspect it. Tap the parent item to go back one level, or Results to return to the same spot in your search.</p>
    <h3>Builds</h3>
    <p>Build profiles show how well each goal fits your hero’s abilities, scaling and role. You can try any profile.</p>
    <p>Drag an item left or right to change its purchase order. You can also focus an item and use the arrow keys. A dashed item stays proposed until you record it.</p>
    <p>Select any hero and tap Find build. Suggestions use that hero’s team, opponents, lane and scaling. Fill gaps keeps recorded choices. Dashed borders mark proposed gear that counts in fights. Tap a proposed item to replace or record it. Open Review build to refresh suggestions, clear them or record them all.</p>
    <p>Choose a Build profile to guide the starting build and the combinations tested. The profile also sets your item goal for this hero and game mode. Quick build suggests items without running fights. Select Find best build to test level 18 combinations against the same opponents. The search ranks builds by 5v5 wins, then draws and fight scores. If none improve on your build, you keep it.</p>
    <p>Open Progression to see when each item starts stacking and which evolutions the fight uses. Both teams get estimates for a 30-minute game or the entered minute if later. Record a count, including 0, to use it in every trial. Clear the count to restore estimates.</p>
    <p>Open Compare builds to preview another set and apply it. Compare from scratch lets you test alternatives without changing your recorded picks. Pred.gg core marks builds with three items seen together in recorded matches. The search fills the other slots. Missing heroes and gear are projected. Check Simulation gaps for assumptions. Use the ? in the header to hide or show tips.</p>
    <h3>Draft</h3><p>Choose your role, then tap a suggestion to pick it. Use the + slots to add heroes in any order. Tap a portrait to change or remove it. Select an Eternal, one minor blessing from each group and one hero augment. Tap the count under any hero to finish their draft choices. Unknown choices can stay blank.</p>
    <p>In Ranked, choose Dawn or Dusk and enter two bans per team in any order. Tap your team pick number or drag between teammates to record a swap. On a keyboard, focus a hero slot and press left or right. Dawn picks first. Both players in a pair can pick in either order. Standard and Other allow mirror picks and have no bans.</p>
    <h3>In game</h3><p>Drag a portrait up or down to change lanes, or use the arrow keys. A ? means the app suggested that lane. Fights and the item picker use it immediately. Drop a portrait on its lane label to confirm it, or use Confirm lanes for both teams. Tap a player’s item row and then a purchase to return to the board. For several purchases, tap Items on either team or open a slot. Each purchase fills the next empty slot. Switch players by portrait. Undo reverses that player’s last change. To replace or remove an item, tap its slot first. Each tap saves immediately.</p>
    <p>Hero fit gives suitable stacking items an early boost. Open Stacking opportunities under a build to see which kills, hits or takedowns count. Enter observed progress under Unit kills or Stacks &amp; active effects. Use Filters to change the order, class or stat for this hero and game mode. Choose Clear filters to restore Hero fit and Tier 3. Open Details to compare stats and abilities or assemble a recipe. Tap a suggested item to see its effect and add it to your build.</p>
    <p>Choose a goal in Sort items or Sort suggestions to rank both lists. Overpower enemy estimates damage over the fight. Anti-tank compares pressure against your chosen target or the most durable known enemy. Without a target it uses an example tank. Burst damage covers the opening three seconds. Sustain estimates your own health recovery per second. Survive burst measures effective health against the enemy damage mix. Tank favors health, both armor types and regeneration. Support favors healing and shielding a teammate. Utility rewards haste, spell shields and counters to the opposing lineup. Each estimate includes what you give up by replacing an item. Choose Find best build to test combinations in combat.</p>
    <h3>Fight estimate</h3><p>Tap fighters to include them. Drag a hero to an enemy to focus them, or to a teammate for healing or shielding when available. Repeat to clear. Solid lines show your choices. Dashed lines show simulated targets. Green includes automatic protection. Open Simulation gaps under the diagram to check assumptions for this board. Simulated wins include the advantage at the time limit. A real match also depends on players, objectives and terrain.</p>
    <h3>Heroes</h3><p>Browse any hero to try gear without changing the match. Compatible test items stay equipped when you switch heroes. Select a player to edit their match build instead.</p>
    <p>BAT means Basic Attack Timer. Your attack speed affects how often most heroes attack. See Movement &amp; Blink for jump stats and ability distances. Set the hero level to estimate base stats. Each item shows the change from the current build, including any stats lost in a swap. Percent stats show changes in percentage points. Change an ability’s rank to see its ratios. Open Patch history for the original changes.</p>
    <p>Ability target follows the opposing hero with the highest max HP. Choose a specific opponent or compare the opposing team at level 18. Open Highest opposing stats to see who leads each stat.</p>
    <p>Estimates include gear and supported effects from draft choices. Open Stacks &amp; active effects to record temporary bonuses and stacks. Descriptions can include effects the estimates leave out.</p>
    <h3>Why these picks?</h3><p>Suggestions start with your role. Your hero sets the build type. Enemy healing, armor and other threats raise matching counters. Ally abilities and purchases affect which gaps to fill. No other player’s role is assumed.</p>
    <p>In Ranked, tap a ban slot for suggestions. <a href="https://pred.gg/heroes" target="_blank" rel="noopener noreferrer">Pred.gg</a> supplies win rates across all roles and ranks. We give smaller samples less weight. These averages influence draft recommendations only. Fight estimates use your match settings.</p>
    <p>With six items, a suggested swap names the slot to replace. Best match looks for new counters or upgrades to unfinished gear. Goals require an estimated gain of at least 1% or 1 HP/s. Swaps that leave a threat uncovered or sacrifice evolved gear or recorded item stacks stay under “Compare only”. Check lost passives and the full price before buying.</p>
    <h3>Patch audit</h3><p><a href="./patches.html">Browse the archive</a> to review source numbers and conflicting values. Community figures are labeled in each hero’s patch history.</p>
    <h3>Saved builds and matches</h3>
    <p>Open Builds in the header to save the selected hero or switch to Matches to save both teams, bans, gear and fight settings. Use Save build on a recommendation to keep a copy before equipping it.</p>
    <p>Choose a save to load, rename, replace or delete it. Try in Heroes leaves the teams alone. Saves stay in this browser until you delete them or clear site data. Reset keeps them.</p>
    <p>Scan build reads the six Final Build icons from a photo. Check the row and choose the hero, role and optional crest. Rate a complete build against a selected opponent or compare several duels. Add notes when you save it. The photo and notes stay out of shared links.</p>
    <h3>Match data</h3><p>This browser saves your match locally and keeps the address up to date. Share includes the full scoreboard and saved shop searches. Some images load from external sites. Use Reset to start over.</p>
    <p>Unofficial fan project. Predecessor and game art belong to their respective owners. No affiliation with Omeda Studios.</p>
    <a target="_blank" rel="noopener" href="https://github.com/nerdalytics/pred-matchup/tree/main/data">View data and sources ↗</a></div>`)
}

function planForSelection(){
  target=null
  const seat=adviceSeat(match)
  const previous=owner(match,seat)
  showPlan(db,match,seat,dialog,open,dialogHead,(next,mode)=>{
    const set=p=>{
      if(seat==='trial') match.trial=p
      else match.players[seat]=p}
    set(next)
    const focus='[data-do="plan"]'
    refreshBuild(focus)
    const label=mode==='clear'?'Suggestions cleared':mode==='record'?'Picks recorded':'Build applied'
    const applied=revision
    offerUndo(label,()=>{
      if(revision!==applied || owner(match,seat)!==next) return notify('Build has changed')
      set(previous)
      refreshBuild(focus)
    })
  },goal=>{
    rememberShop(match,'item',seat,{...shopFor(match,'item',seat),order:goal})
    save()
    refreshSuggestions()
  })
}

function showPurchase(recent,slot){
  if(match.view==='Draft'){
    match.view='In game'
    match.active=target.seat
  }
  if(match.view==='Heroes') return refreshBuild(`[data-slot="${slot}"]`, recent)
  update(recent.label, `[data-slot="${slot}"]`,recent)
  app.querySelector('.equipment')?.scrollIntoView({block:'nearest'})
}

function chooseLayout(layout) {
  if (!isLayout(layout) || match.layout === layout) return
  match.layout = layout
  syncLayout(document, layout)
  save()
}

function action(name, reference) {
  switch (name) {
    case 'controls': {
      const p=owner(match,adviceSeat(match))
      target=null
      return open(dialogHead(`${db.heroes.get(p.hero).name} · Controls`)+controlsSheet(db,p,match.layout))
    }
    case 'plan': return planForSelection()
    case 'scanBuild': return startBuildPhoto()
    case 'stacks': return openIcons({push:true, stacks:true})
    case 'coverage':
      open(coverageDialog(db), true)
      return bindCoverage(dialog, reference)
    case 'copy': return shareLink(false)
    case 'share': return shareLink(true)
    case 'close': return dialog.close()
    case 'heroes': return choose('hero', 0)
    case 'editHero': return choose('hero', match.active)
    case 'history': return showHistory(db, owner(match, selectedSeat(match)).hero, dialog, open)
    case 'browse': return choose('browse', 'trial')
    case 'clearTrial':
      match.trial.items.fill('')
      match.trial.crest = ''
      prune(db,match.trial)
      return update('', '[data-slot="0"]')
    case 'profile':
      match.trying = false
      match.view = 'Heroes'
      update('', '[data-view="Heroes"]')
      return window.scrollTo(0, 0)
    case 'moreItems':
      match.showAll = !match.showAll
      return refreshBuild('[data-do="moreItems"]')
    case 'mine':
      if(match.view==='Draft') match.draftSeat=0
      else match.active=0
      update('', '[data-seat="0"]')
      return app.querySelector('.equipment, [data-loadout]')?.scrollIntoView({block: 'nearest'})
    case 'reset': {
      const {mode,role,shops,explain,layout}=match
      match = {...newMatch(),mode,role,shops,explain,layout}
      update('Match reset')
      return window.scrollTo(0, 0)
    }
    case 'replace':
      match.players[target.seat] = {...player(target.id), role:target.id ? match.players[target.seat].role : ''}
      return finishPick(target.seat,target.id)
    case 'switch': return changeMode(target.mode)
  }
}

document.querySelector('#help').onclick = help
document.querySelector('#reset').onclick = () => {
  if (match) confirmChange('Reset match?', 'Clear both teams, all bans and equipment. Keep your role, mode and shop filters.', 'reset', 'Reset match')
}

// Sorting changes only the item recommendations. Keep the fight and any
// expanded panels in place, even when the edited slot belongs to a test hero.
function refreshSuggestions(focus, fromPicker=false) {
  const filters=app.querySelector('.advice-filters')
  if (!filters) return
  const open=filters.open
  filters.closest('.suggest').outerHTML=itemPicks(db,match)
  if (!fromPicker) app.querySelector('.advice-filters').open=open
  if (focus) app.querySelector(focus)?.focus({preventScroll:true})
}

function refreshGoal() {
  if (isGoal(shopFor(match,'suggested',adviceSeat(match)).order)) refreshSuggestions()
}

// Keep the rest of the scoreboard, scroll position and reports in place
// during rapid target changes. Preferences appear before the worker replies.
function refreshBoard(focus) {
  const panel=app.querySelector('.duel')
  const board=panel.querySelector('[data-board]')
  const expanded=board.querySelector('.plans').open
  board.innerHTML=boardContents(db,match)
  board.querySelector('.plans').open=expanded
  panel.querySelector('[data-size]').textContent=lineupSize(match)
  if (focus) panel.querySelector(focus)?.focus({preventScroll:true})
  save()
  refreshFight(db,match,true)
  refreshGoal()
}

// Keep feedback above the board so it never covers another target.
let boardTimer
function boardMessage(message) {
  const label=app.querySelector('[data-drag-label]')
  clearTimeout(boardTimer)
  label.textContent=message
  boardTimer=setTimeout(()=>{
    if(!label.parentElement.classList.contains('aiming'))label.textContent=''
  },1300)
}

function swapOrder(from,to,byNumber=false) {
  if (!swapPicks(match,from,to)) return
  const index = match.pickOrder.indexOf(from)
  const focus = byNumber ? `[data-position="${index+1}"]` : `[data-seat="${from}"]`
  update('', focus)
}

function moveHero(seat,lane) {
  if (!placeInLane(match,seat,lane,db)) return
  match.active = seat
  refreshBuild(`[data-seat="${seat}"]`)
}
bindPickDrag(app,swapOrder,moveHero)
bindItemDrag(document,(from,to,quick)=>{
  if (quick) {
    if (!target?.fast || !quickMove(db,match,target,from,to)) return
    target.dirty = true
    save()
    return syncQuick(`[data-quick-slot="${to}"]`)
  }
  const seat = selectedSeat(match)
  const p = owner(match,seat)
  const {items,planned} = p
  if (!reorderItems(p,from,to)) return
  refreshBuild(`[data-slot="${to}"]`)
  const moved = revision
  offerUndo(`${db.items.get(p.items[to]).name} moved to slot ${to+1}`,()=>{
    if (revision!==moved || p!==owner(match,seat)) return notify('Build has changed')
    p.items = items
    if (planned) p.planned = planned
    else delete p.planned
    refreshBuild(`[data-slot="${from}"]`)
    notify('Item order restored')
  })
})
app.addEventListener('keydown',event=>{
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const person = event.target.closest('.lane-person')
  if (person && ['ArrowUp','ArrowDown'].includes(event.key)) {
    const index = lanes.indexOf(person.closest('[data-lane]').dataset.lane)
    event.preventDefault()
    return moveHero(Number(person.dataset.seat), lanes[index + (event.key==='ArrowUp' ? -1 : 1)])
  }
  const seat = event.target.closest('[data-order-seat] [data-seat]')
  if (!seat || !['ArrowLeft','ArrowRight'].includes(event.key)) return
  event.preventDefault()
  const from = Number(seat.dataset.seat)
  const index = match.pickOrder.indexOf(from)
  swapOrder(from,match.pickOrder[index+(event.key==='ArrowRight'?1:-1)])
})

bindAim(app, (from,to)=>{
  const change=assignLink(match,duelSeats(match,db),from,to,canDirectAid(match.players[from]))
  if(!change)return
  refreshBoard()
  const verb=change.key==='aid'?'Help':'Focus'
  const recipient=change.clear?'Automatic':nameAt(db,match,to)
  boardMessage(`${verb} · ${nameAt(db,match,from)} → ${recipient}`)
},boardMessage)

function refreshBuild(focus,recent) {
  const section = node => {
    if (node.dataset.effect) return node.dataset.effect
    if (node.dataset.loadout != null) return 'loadout'
    for (const key of ['kills','objectives','fight']) if (node.classList.contains(key)) return key
    return node.querySelector('summary').textContent
  }
  const expanded = new Set([...app.querySelectorAll('details[open]')].map(section))
  update('', null, recent)
  for (const node of app.querySelectorAll('details')) {
    if (!node.closest('[data-selected-result],[data-fight-summary]')) node.open = expanded.has(section(node))
  }
  app.querySelector(focus)?.focus({preventScroll:true})
}

app.addEventListener('input',event=>{
  const field=event.target
  if (field.matches('input[data-kills]')) {
    field.closest('label').querySelector('output').textContent=field.value
    field.closest('.kill-count').querySelector('input[type=number]').value=field.value
  }
  if (field.dataset.plan==='at') {
    field.closest('label').querySelector('output').textContent=`${field.value}s`
  }
  if (field.type==='range' && field.dataset.fight) {
    changeFight(db,match,field)
    save()
  }
})
app.addEventListener('toggle',event=>{
  const field=event.target
  if (field.matches('details.fight') && field.open!==match.fight.expanded) {
    match.fight.expanded=field.open
    save()
  }
},true)
app.addEventListener('change', event => {
  const node=event.target
  if(node.dataset.plan) {
    if(changeGroup(match,duelSeats(match,db),node.dataset.plan,node.value)) return refreshBoard(`[data-plan="${node.dataset.plan}"]`)
    return
  }
  if(node.dataset.objective) {
    changeObjective(match,node)
    return refreshBuild(`[data-objective="${node.dataset.objective}"]`)
  }
  if (node.dataset.fight) {
    if (node.dataset.fight==='peak') {
      match.fight.peak=node.checked
      return refreshBuild('[data-fight="peak"]')
    }
    if(node.type!=='range'){
      changeFight(db,match,node)
      save()
    }
    if (['seconds','minute','ally','enemy'].includes(node.dataset.fight)) refreshGoal()
    return
  }
  if(node.dataset.scoreRole!=null) {
    placeInLane(match,match.active,node.value,db)
    return refreshBuild('[data-score-role]')
  }
  if(node.dataset.potion!=null) {
    match.players[match.active].potion=node.value
    return refreshBuild('[data-potion]')
  }
  if (event.target.dataset.shop) {
    rememberShop(match,'suggested',adviceSeat(match),readShop(app))
    save()
    return refreshSuggestions(`[data-shop="${event.target.dataset.shop}"]`)
  }
  const field = event.target
  const {rank,scenario,condition,opponent,peak} = field.dataset
  const setting = ['rank','scenario','condition','opponent','peak','level'].find(k=>field.dataset[k]!=null || field.id===k)
  if (setting) {
    const seat = match.view==='Draft' ? match.draftSeat : selectedSeat(match)
    const p = owner(match,seat)
    if (setting==='level') p.level = Number(field.value)
    if (opponent!=null) p.opponent = field.value
    if (peak!=null) p.peak = field.checked
    if (condition && ((field.dataset.stance!=null && field.value==='auto') ||
      (field.type==='number' && field.value==='' && !field.validity.badInput))) delete p.conditions[condition]
    else if (condition) {
      if (field.type!=='checkbox' && (!field.value || !field.validity.valid)) {
        field.value = p.conditions[condition] ?? ''
        return notify(`Enter a whole number from 0 to ${field.max}`)
      }
      p.conditions[condition] = field.type==='checkbox' ? Number(field.checked) : Number(field.value)
    }
    if (rank) {
      if (field.value === 'auto') delete p.ranks[rank]
      else p.ranks[rank] = Number(field.value)
    }
    if (scenario) {
      if (!event.target.value || !event.target.validity.valid) {
        event.target.value = p[scenario]
        return notify(`Enter a whole number from 1 to ${event.target.max}`)
      }
      p[scenario] = Number(event.target.value)
    }
    const selector = setting==='level' ? '#level' : `[data-${setting}="${field.dataset[setting]}"]`
    return refreshBuild(condition?`${selector}[type="${field.type}"]`:selector)
  }
  if (event.target.id !== 'mode') return
  const mode = event.target.value
  event.preventDefault()
  const duplicates = mirrors(match)
  if (mode === 'Ranked' && duplicates.length) {
    open(`${dialogHead('Mirror picks')}<div class="info"><p>Ranked requires unique heroes. Change one pick for ${duplicates.map(id => db.heroes.get(id).name).join(', ')} first.</p><button class="primary" data-do="close">Back to match</button></div>`)
    return
  }
  if (match.bans.some(Boolean)) {
    target = {mode}
    confirmChange('Remove bans?', `${mode} has no bans. Your teams and equipment will stay in place.`, 'switch', 'Switch mode')
  } else changeMode(mode)
})

app.addEventListener('click', event => {
  const button = event.target.closest('button')
  if (!button) return
  const data = button.dataset
  if (data.scan != null) return startScan()
  if (data.confirmLanes != null) {
    for (const side of [0,1]) {
      laneSeats(match,side,db).forEach((seat,index)=>{
        const p = match.players[seat]
        if (seat && p.hero) p.role = lanes[index]
      })
    }
    return refreshBuild(`[data-seat="${match.active}"]`)
  }
  if (data.teamShop != null || data.record != null) {
    const single = data.record != null
    const seat = single ? Number(data.record) : teamSeat(match, Number(data.teamShop))
    const changed = seat !== match.active
    match.active = seat
    const player=match.players[seat]
    const empty=nextEmpty(player.items)
    const tapped=single ? [...button.children].findIndex(node=>node.contains(event.target)) : -1
    const slot=tapped>=0 && (empty<0 || player.planned?.[tapped]) ? tapped : empty
    choose('item', seat, slot, single)
    focusAfterClose = single ? `[data-record="${seat}"]` : `[data-team-shop="${data.teamShop}"]`
    if (changed) {
      target.dirty = true
      save()
    }
    return
  }
  if (data.layout) return chooseLayout(data.layout)
  if (data.do) return action(data.do,data.coverageNumber)
  if (data.fighter!=null || data.groupPreset) {
    const toggle=data.fighter!=null
    if(!changeGroup(match,duelSeats(match,db),toggle?'toggle':'preset',data.fighter??data.groupPreset))return notify('Keep one fighter per side. Add another first.')
    return refreshBoard(toggle?`[data-fighter="${data.fighter}"]`:`[data-group-preset="${data.groupPreset}"]`)
  }
  if (data.clearShop) {
    rememberShop(match,'suggested',adviceSeat(match))
    delete match.showAll
    save()
    return refreshSuggestions('[data-shop="order"]')
  }
  if (data.view) {
    if (data.view === 'Icons') {
      if (inIcons()) return gallery.results()
      return openIcons({push:true})
    }
    if (inIcons()) leaveIcons(data.view,true)
    if (match.view === data.view) return
    if (match.view === 'Draft') match.active = 0
    if (data.view === 'Heroes') match.trying = !match.players[match.active].hero
    match.view = data.view
    window.scrollTo(0,0)
    return update('', `[data-view="${data.view}"]`)
  }
  if (data.member != null) {
    match.trying = data.member === 'trial'
    if (!match.trying) match.active = Number(data.member)
    return update('', `[data-member="${data.member}"]`)
  }
  if (data.firstPick) {
    match.firstPick=match.firstPick===data.firstPick?'':data.firstPick
    return update('',`[data-first-pick="${data.firstPick}"]`)
  }
  if (data.position) return swapOrder(0,match.pickOrder[Number(data.position)-1],true)
  if (data.role) {
    const role = roles.find(option => option === data.role)
    if (!role) return
    // Changing your draft role must not create two confirmed occupants.
    if (match.players.slice(1,5).some(p=>p.role===role)) placeInLane(match,0,role,db)
    else match.role = role
    return update('', `[data-role="${role}"]`)
  }
  if (data.pick) return chooseHero(0, data.pick)
  if (data.ban != null) return choose('ban', +data.ban)
  if (data.choice) {
    const seat = match.view==='Draft' ? match.draftSeat : selectedSeat(match)
    if (data.choice==='eternal') {
      choose('eternal',seat)
      focusAfterClose='[data-choice=eternal]'
      return
    }
    changeChoice(db,owner(match,seat),data.choice,button.getAttribute('aria-pressed')==='true' ? '' : button.value)
    return refreshBuild(`[data-choice="${data.choice}"][value="${button.value}"]`)
  }
  if (data.setup != null) {
    match.draftSeat = +data.setup
    update('', '[data-choice="eternal"]')
    app.querySelector('[data-loadout]')?.scrollIntoView({block:'nearest'})
    return
  }
  if (data.seat != null) {
    const n = Number(data.seat)
    if (match.view === 'Draft' || match.active === n) return choose('hero', n)
    match.active = n
    if (!match.players[n].hero) {
      update('', `[data-seat="${n}"]`)
      return choose('hero',n)
    }
    return update('', `[data-seat="${n}"]`)
  }
  if (data.slot != null) {
    if (['eternal','crest'].includes(data.slot)) return choose(data.slot, selectedSeat(match))
    return choose('item', selectedSeat(match), Number(data.slot))
  }
  if (data.details) {
    const seat=adviceSeat(match)
    target = {type:'suggested', seat, id:data.details}
    const p=owner(match,seat)
    const slot=p.items.indexOf('')
    if(!match.explain && match.view==='In game' && slot>=0 && !assembly(db,p,data.details)){
      const prior=structuredClone(p)
      const recent=equip(p,slot,data.details)
      update('',null,recent)
      const applied=revision
      offerUndo(recent.label,()=>{
        if(revision!==applied) return notify('Build has changed')
        match.players[seat]=prior
        update('Item change undone',null)
      })
      return
    }
    return open(details(db, match, data.details,seat))
  }
})

// Keep an expanded recipe and its net preview in view below the shop filters.
dialog.addEventListener('toggle',event=>{
  const panel=event.target
  if (!panel.open || !panel.matches('.shop-row .recipe')) return
  const list=panel.closest('#options')
  list.scrollTop += panel.getBoundingClientRect().top - list.getBoundingClientRect().top
},true)

dialog.addEventListener('change', event => { if (event.target.dataset.shop) filterResults() })
dialog.addEventListener('input', event => { if (event.target.id === 'query') filterResults() })
dialog.addEventListener('click', event => {
  if (event.target === dialog) {
    const r = dialog.getBoundingClientRect()
    if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close()
    return
  }
  const button = event.target.closest('button')
  if (!button || button.disabled) return
  const data = button.dataset
  if (data.buildIcon) return inspectBuildIcon(db,button)
  if (data.layout) return chooseLayout(data.layout)
  if (data.do) return action(data.do,data.coverageNumber)
  if (data.clearShop) {
    savePickerFilters()
    showPicker()
    return dialog.querySelector('[data-clear-shop]').focus({preventScroll:true})
  }
  if (data.filter) {
    dialog.querySelectorAll('[data-filter]').forEach(b=>{b.setAttribute('aria-pressed', b === button)})
    return filterResults()
  }
  if (target?.session && (target.fast || data.quickMode != null)) return quickAction(data)
  if (data.value != null) return assign(data.value)
  if (data.assemble) {
    const p = owner(match,target.seat)
    const plan = assembly(db,p,data.assemble,target.slot)
    if (!plan) return
    const recent = equip(p,plan.slot,data.assemble,plan.consumed)
    if(target.type!=='suggested') clearShopQuery(match,'item',target.seat)
    return showPurchase(recent,plan.slot)
  }
  if (data.buy != null && target?.type==='suggested') {
    const slot = Number(data.buy)
    const p=owner(match,target.seat)
    if (!Number.isInteger(slot) || slot<0 || slot>=p.items.length || conflicts(db,p,db.items.get(target.id),slot)) return
    showPurchase(equip(p,slot,target.id),slot)
  }
})

// A daily data refresh may publish the same application build. Only update
// the shortlist when resuming, leaving open dialogs and the match intact.
function watchForm() {
  let checked = Date.now()
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || Date.now() - checked < 3600_000) return
    checked = Date.now()
    const form = await fetchForm()
    if (form) db.form = form
    const cards = app.querySelector('.ranked-picks')
    if (!cards || cards.matches(':focus-within') || document.querySelector('dialog[open]')) return
    if (form || !currentForm(db,match)) cards.outerHTML = heroPicks(db,match)
  })
}

async function start() {
  const form = fetchForm()
  const data = await Promise.all(['heroes', 'items', 'eternals', 'strategy', 'hero-stats', 'item-stats', 'abilities', 'scaling', 'modifiers', 'timings', 'blessings', 'augments', 'bat', 'movement', 'mobility', 'recipes', 'crest-paths', 'combat'].map(async name => {
    const response = await fetch(`./data/${name}.json`)
    if (!response.ok) throw new Error(`Failed to load ${name}`)
    return response.json()
  }))
  db = catalog(...data)
  db.form = await form
  watchForm()
  let saved
  try { saved = JSON.parse(localStorage.getItem(storageKey)) } catch { /* Use an empty match. */ }
  const value=new URL(location.href).searchParams.get('m')
  match = restore(db, saved)
  if (value!=null) {
    try { match=await decodeMatch(db,value); ready=true }
    catch {
      notify('Invalid or unsupported link. Showing the saved match on this device.')
      history.replaceState(null,'',matchURL())
    }
  } else {
    if (['#heroes','#stats','#abilities','#movement','#bat'].includes(location.hash)) match.view = 'Heroes'
    const hero = location.hash.match(/^#heroes\/([a-z0-9-]+)$/)?.[1]
    if (hero && db.heroes.has(hero)) {
      match.view = 'Heroes'
      match.trying = true
      match.trial = player(hero)
    }
  }
  if (isIconRoute(location.hash)) {
    explanationMode()
    openIcons()
    previousPage = null
  } else draw()
  window.addEventListener('popstate',()=>{
    if (isIconRoute(location.hash)) openIcons({restore:true})
    else if (inIcons()) leaveIcons(match.view,false)
    else return
    // Older history entries can predate a purchase. Keep the current match.
    if (revision) writeLink(revision)
  })
  const coverage = location.hash.match(/^#coverage(?:\/(source|resolved|open|estimate|likely|\d+))?$/)
  if (coverage) action('coverage',coverage[1])
  if (value==null && (saved || location.hash)) writeLink(revision)
  builds.disabled=false
  share.disabled=false
  watchForUpdates(()=> (ready || (!revision && value==null)) && !document.querySelector('dialog[open],input:focus'))
  roundUpdates=watchRounds(db)
  bindRoundNotice(document.querySelector('#round-notice'),roundUpdates,()=>openSaves(true))
  if (['#stats','#abilities','#movement','#bat'].includes(location.hash)) document.getElementById(location.hash.slice(1))?.scrollIntoView()
}

start().catch(error => {
  console.error(error)
  main.innerHTML = '<p>Couldn’t load the match data. Check your connection and <a href="./">try again</a>.</p>'
})
