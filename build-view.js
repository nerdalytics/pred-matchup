import { art, esc } from './ui.js'
import { icon } from './icons.js'
import { choiceButton } from './choices.js'
import { goalLabels } from './item-goals.js'
import { choices } from './loadout.js'
import { buildKeys, draftKeys, itemKeys, pickValue } from './planned.js'
import { buildStats, format, stats } from './stats.js'

export function buildTools(db, p, extra = '') {
  const plan = planButton(db, p)
  if (!plan) return ''
  return `<div class="build-tools">${plan}
    <button class="link controls-trigger" type="button" data-do="controls" aria-haspopup="dialog">${icon('controller', 18)}Controls</button>
    ${extra}</div>`
}

export function planButton(db, p) {
  if (!db.heroes.has(p.hero)) return ''
  return `<button class="plan-trigger" data-do="plan">${icon('spark', 17)}${p.planned ? 'Review plan' : 'Plan build'}</button>`
}

const labels = {
  eternal: 'Eternal',
  first: 'Blessing 1',
  second: 'Blessing 2',
  augment: 'Augment',
  crest: 'Crest',
}

function synergyPanel(reasons) {
  if (!reasons?.length) return ''
  const [lead, ...others] = reasons
  return `<div class="plan-synergies">
    <small>Item synergy</small>
    <p>${esc(lead)}</p>
    ${others.length ? `<details><summary>More interactions · ${others.length}</summary>${others.map((text) => `<p>${esc(text)}</p>`).join('')}</details>` : ''}
  </div>`
}

function pairTests(db, rows) {
  if (!rows?.length) return ''
  return `<details class="plan-combos">
    <summary>Item combos tested · ${rows.length}</summary>
    <p>Each pair shows the best record of a full build containing it in the same initial 5v5 trials. Wins include leads at the time limit. Finalists ran again in fresh trials.</p>
    ${rows
      .map(({ items, reason, wins, draws, trials, selected }) => {
        const pair = items.map((id) => esc(db.items.get(id).name)).join(' + ')
        return `<article>
        <b>${pair}</b>
        <span>${wins}/${trials} wins${draws ? ` · ${draws} drawn` : ''}${selected ? ' · In plan' : ''}</span>
        <p>${esc(reason)}</p>
      </article>`
      })
      .join('')}
  </details>`
}

function scorePanel(db, match, seat, plan) {
  const result = plan.search
  if (!result) return ''
  const { tested, itemSets, trials, before, after, focusSeats, filled, changed, original } = result
  const sameItems =
    changed && original && original.items.toSorted().join() === plan.player.items.toSorted().join()
  const score = (n) => Number(n.toFixed(1))
  const line = (key, label) =>
    `<div><span>${label}</span><b>${score(before[key])} → ${score(after[key])}</b></div>`
  const group = focusSeats.map((i) => esc(db.heroes.get(match.players[i].hero)?.name ?? 'Sample')).join(' · ')
  const focus = match.fight.group?.seats.includes(seat) ? 'Selected fight' : 'Duel'
  return `<section class="plan-scores" role="status">
    <strong>${changed ? 'Revised build' : 'Kept first build'} · ${itemSets} item ${itemSets === 1 ? 'set' : 'sets'} tested</strong>
    ${sameItems ? `<p>Same items. ${original.crest === plan.player.crest ? 'Only draft choices changed.' : 'The crest changed.'}</p>` : ''}
    <div class="plan-wins"><span>5v5 wins</span><b>${before.wins}/${trials} → ${after.wins}/${trials}</b></div>
    ${before.draws || after.draws ? line('draws', '5v5 draws') : ''}
    ${changed && before.wins === after.wins ? `<p>Wins tied. ${after.draws > before.draws ? 'Fewer losses decided the result.' : 'The revised build scored higher.'}</p>` : ''}
    <small>Level 18 · ${tested} builds simulated</small>
    <p class="tip">Wins include leads at the time limit. A fight win doesn’t guarantee a match win.</p>
    <details>
      <summary>5v5 score &amp; ${focus.toLowerCase()}</summary>
      ${line('team', '5v5 score')}${line('focus', focus)}
      <p>${group}. We rank builds by 5v5 wins, then draws and fight scores. Scores combine results, survivors and health on a scale of 0–100.</p>
      ${result.goalFloor ? `<p>Finalists must keep at least ${Math.round(result.goalFloor * 100)}% of the starting build’s estimated profile value.</p>` : ''}
      <p>The finalists faced ${trials} fresh trials per fight. We projected gear or choices for ${filled} other players and sampled ${result.sampled} missing heroes.</p>
    </details>
    ${pairTests(db, result.pairTests)}
  </section>`
}

function deltas(db, original, p) {
  const before = buildStats(db, original).total
  const after = buildStats(db, p).total
  const rows = Object.entries(stats).flatMap(([key, name]) => {
    const a = before[key] ?? 0,
      b = after[key] ?? 0
    if (format(key, a) === format(key, b)) return []
    return [
      `<div><span>${name}</span><span>${format(key, a)} → <b class="${b > a ? 'gain' : 'loss'}">${format(key, b)}</b></span></div>`,
    ]
  })
  return rows.length
    ? `<details class="plan-stats"><summary>Stat changes · Level ${original.level}</summary>${rows.join('')}</details>`
    : ''
}

function choiceNames(db, p) {
  const { minors, augment } = choices(db, p)
  return {
    eternal: db.eternals.get(p.eternal),
    first: minors[0],
    second: minors[1],
    augment,
    crest: db.items.get(p.crest),
  }
}

export function previewPlan(db, context, plan, original, fresh = false, goal = plan.goal) {
  const { match, seat } = context
  const saved = match.players[seat]
  const p = plan.player
  const openKeys = buildKeys.filter((k) => !pickValue(saved, k) && pickValue(p, k))
  const names = choiceNames(db, p)
  const initial = plan.search?.original
  const previous = initial && choiceNames(db, initial)
  const prior = (key) => {
    if (!initial || pickValue(initial, key) === pickValue(p, key)) return ''
    const old = itemKeys.includes(key) ? db.items.get(initial.items[key]) : previous[key]
    return old ? `<span class="tip was">Was ${esc(old.name)}</span>` : ''
  }
  const items = p.items.map((id) => db.items.get(id))
  const cost = items.reduce((sum, item, i) => sum + (saved.items[i] ? 0 : (item?.cost ?? 0)), 0)
  const reason = (key) => (openKeys.includes(key) ? (plan.reasons[key] ?? 'In current plan') : 'Recorded')
  const same = (key) => pickValue(original, key) === pickValue(p, key)
  const kept = original.planned && Object.keys(original.planned).every(same)
  const display = (key, entry) => `<div class="plan-choice">
    ${entry?.image ? art(entry, key) : icon(key === 'augment' ? 'spark' : 'crystal', 20)}
    <div><small>${labels[key]}</small><b>${esc(entry?.name ?? 'Open')}</b>${prior(key)}
      ${entry && reason(key) ? `<span class="${openKeys.includes(key) ? 'tip' : 'fixed'}">${esc(reason(key))}</span>` : ''}</div></div>`
  const list = items
    .map((item, i) =>
      item
        ? `<div class="plan-item">
    ${art(item)}<div><b>${i + 1} · ${esc(item.name)}</b>${prior(String(i))}
    <span class="${saved.items[i] ? 'fixed' : 'tip'}">${esc(reason(String(i)) ?? item.hint)}</span></div></div>`
        : '',
    )
    .join('')
  const status = plan.futureCrest
  const canTest = openKeys.length > 0 && !plan.search
  const options = []
  const button = (key, title, css = 'secondary') =>
    `<button class="${css}" data-apply="${key}">${title}</button>`
  if (!fresh && openKeys.length) {
    const pending = openKeys.filter((k) => !same(k))
    const draft = pending.some((k) => draftKeys.includes(k))
    const gear = pending.some((k) => itemKeys.includes(k))
    if (draft && (gear || pending.includes('crest'))) options.push(button('draft', 'Draft only'))
    if (gear && (draft || pending.includes('crest'))) options.push(button('items', 'Items only'))
    if (pending.length) options.push(button('all', original.planned ? 'Update plan' : 'Fill gaps', 'primary'))
  }
  return `<div class="plan-content">
    <div class="plan-top">
      <small>Build profile</small>
      <span class="plan-cost"><small>${fresh ? 'Preview only' : openKeys.length ? 'Open slots' : 'Build complete'}</small>
        <b class="cost">${icon('coin', 15)}${cost.toLocaleString('en')} gold</b></span>
    </div>
    <div class="plan-config">
      ${choiceButton('Build profile', 'data-plan-profile', { fit: 'Hero fit', ...goalLabels }, goal)}
      ${canTest ? `<button class="simulate-plan" data-plan-action="search">${icon('In game', 16)}Simulate builds</button>` : ''}
    </div>
    ${scorePanel(db, match, seat, plan)}
    <div role="status" data-plan-progress></div>
    <p class="tip">${fresh ? 'Preview only. Your build stays unchanged.' : openKeys.length ? 'Recorded picks stay in place. Prices exclude recipe credit.' : 'All picks are recorded. Compare a fresh build or choose a swap in the item list.'}
      ${canTest ? 'Your profile guides the starting build and the combos tested in level 18 fights.' : ''}</p>
    ${synergyPanel(plan.synergies)}
    <div class="plan-items">${list}</div>
    ${display('crest', names.crest)}
    ${status ? `<p class="next-crest">Evolve toward <b>${esc(db.items.get(status.id)?.name)}</b><span class="tip">${esc(status.reason)}</span></p>` : ''}
    <div class="plan-choices">${draftKeys.map((k) => display(k, names[k])).join('')}</div>
    ${deltas(db, original, p)}
    <div class="plan-manage">
      ${fresh || buildKeys.some((k) => pickValue(saved, k)) ? `<button data-plan-action="fresh">${fresh ? 'Back to current build' : 'Compare from scratch'}</button>` : ''}
      ${!fresh && original.planned ? `<button data-plan-action="replan">Replan suggestions</button>${kept ? button('record', 'Record current picks', 'link') : ''}${button('clear', 'Clear suggestions', 'link')}` : ''}
    </div>
  </div>${options.length ? `<div class="plan-actions">${options.join('')}</div>` : ''}`
}
