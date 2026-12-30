import { growthNote } from './stacking.js'
import { purchasePanel } from './purchase-view.js'
import { earlyPurchases } from './item-growth.js'
import { gearReport } from './gear-view.js'
import { art, esc } from './ui.js'
import { icon } from './icons.js'
import { choiceButton } from './choices.js'
import { profileGuide, profileHint } from './profile-guide.js'
import { goalLabels } from './item-goals.js'
import { choices } from './loadout.js'
import { buildKeys, draftKeys, itemKeys, pickValue } from './planned.js'
import { buildStats } from './stats.js'
import { format, stats } from './stats-view.js'

export function buildTools(db, p, extra = '') {
  const plan = planButton(db, p)
  if (!plan) return ''
  return `<div class="build-tools">${plan}
    <button class="link controls-trigger" type="button" data-do="controls" aria-haspopup="dialog">${icon('controller', 18)}Controls</button>
    ${extra}</div>`
}

export function planButton(db, p) {
  if (!db.heroes.has(p.hero)) return ''
  return `<button class="plan-trigger" data-do="plan">${icon('spark', 17)}${p.planned ? 'Review build' : 'Find build'}</button>`
}

const profileTips = {
  frontline: 'Tank values health, physical and magical armor, and regeneration throughout the fight.',
  support: 'Aid per second estimates healing, shields and damage prevented for a nearby ally.',
  utility: 'Utility points reward haste, spell shields and counters to the enemy team.',
}

const labels = {
  eternal: 'Eternal',
  first: 'Blessing 1',
  second: 'Blessing 2',
  augment: 'Augment',
  crest: 'Crest',
}

function choiceArt(key, entry) {
  if (!entry) return icon(key === 'augment' ? 'spark' : 'crystal', 20)
  return art(entry, key === 'first' || key === 'second' ? 'minor' : key)
}

function synergyPanel(row) {
  const reasons = [...new Set([...(row.synergies ?? []), ...(row.pairs ?? []).map((pair) => pair.reason)])]
  if (!reasons.length) return ''
  const [lead, ...others] = reasons
  return `<div class="plan-synergies">
    <small>Item synergy</small>
    <p>${esc(lead)}</p>
    ${others.length ? `<details><summary>More interactions · ${others.length}</summary>${others.map((text) => `<p>${esc(text)}</p>`).join('')}</details>` : ''}
  </div>`
}

const score = (n) => Number(n.toFixed(1))
const coreBadge = '<span class="core-badge">Pred.gg core</span>'

function tournamentSource(db, { label = 'Finalist', opponent }) {
  const enemy = db.heroes.get(opponent)
  const source = enemy ? `${label} vs ${enemy.name}` : label
  return `<span class="core-badge">Tournament</span> ${esc(source)}`
}

function coreLabel({ popular, highest }) {
  if (popular && highest) return 'Most played · Highest win rate'
  return popular ? 'Most played' : 'Highest win rate'
}

function observedCore(db, community) {
  if (!community) return ''
  const { items, patch, winRate, matches, url } = community
  const names = items.map((id) => db.items.get(id).name).join(' + ')
  return `<p class="tip plan-observed"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Pred.gg</a> · ${esc(patch)} · default hero builds.
    ${coreLabel(community)} among the cores shown.${community.highest ? ' Win rate ranking requires 50 matches.' : ''}
    ${esc(names)} had a ${esc(winRate)}% win rate in ${matches.toLocaleString('en')} recorded matches. The search fills the other slots.</p>`
}

const rowName = (row, index, start) => {
  if (row.recommended) return row.reference ? 'Recommended · Current gear' : 'Recommended'
  if (row.reference) return 'Current gear'
  if (row.initial) return start
  return `Build ${index + 1}`
}

function changesFrom(base, p, initialCrest, nextCrest) {
  const items = base.items.toSorted().join() !== p.items.toSorted().join()
  const changed = []
  if (items) {
    const slots = itemKeys.filter((k) => base.items[k] !== p.items[k]).map((k) => `#${Number(k) + 1}`)
    changed.push(slots.length === itemKeys.length ? 'Change all six slots' : `Swap ${slots.join(', ')}`)
  } else if (itemKeys.some((k) => base.items[k] !== p.items[k])) changed.push('Change purchase order')
  if (base.crest !== p.crest) changed.push('Change crest')
  else if (initialCrest && nextCrest && initialCrest.id !== nextCrest.id)
    changed.push('Change crest evolution')
  if (draftKeys.some((k) => pickValue(base, k) !== pickValue(p, k))) changed.push('Change draft')
  return changed.join(' · ') || 'Same items and draft'
}

function comparisonList(db, result, start, showing) {
  const { comparisons, trials } = result
  if (comparisons.length < 2) return ''
  const base = comparisons.find((r) => r.initial)
  return `<details class="plan-compare">
    <summary>Compare builds · ${comparisons.length} ${comparisons.some((row) => row.community) ? coreBadge : ''}</summary>
    <p>Tap a build to preview its items and draft choices. All faced the same ${trials} final 5v5 trials.</p>
    ${comparisons
      .map((row, i) => {
        const items = row.player.items.map((id) => db.items.get(id))
        const names = items.map((item) => item.name).join(', ')
        const pairs = row.pairs.map((pair) => pair.items.map((id) => db.items.get(id).name).join(' + '))
        const draft = choiceNames(db, row.player)
        draft.crest = db.items.get(row.futureCrest?.id) ?? draft.crest
        const picks = ['crest', ...draftKeys].filter((key) => draft[key])
        const label = rowName(row, i, start)
        const active = showing === row
        return `<button type="button" class="plan-option" data-preview="${i}" aria-pressed="${active}" aria-description="${esc(names)}">
        <span class="plan-caption"><b>${active ? '✓ ' : ''}${label}</b><span>${row.wins}/${trials} wins${row.draws ? ` · ${row.draws} drawn` : ''}</span></span>
        <span class="plan-gallery">
          <span class="plan-icons">${items.map((item) => art(item)).join('')}</span>
          <span class="plan-draft-icons">${picks.map((key) => choiceArt(key, draft[key])).join('')}</span>
        </span>
        <span class="plan-loadout">${picks.map((key) => esc(draft[key].name)).join(' · ')}</span>
        ${row.tournament ? `<span class="plan-diff">${tournamentSource(db, row.tournament)}</span>` : ''}
        <span class="plan-diff">${row.community ? `${coreBadge} ${coreLabel(row.community)} · ` : ''}${row.initial ? (row.recommended ? start : 'Starting build') : esc(changesFrom(base.player, row.player, base.futureCrest, row.futureCrest))}${!row.eligible ? ' · Below profile target' : ''}</span>
        ${pairs.length ? `<span class="plan-pairs">${esc(pairs.join(' · '))}</span>` : ''}
      </button>`
      })
      .join('')}
  </details>`
}

const progressSources = { recorded: 'Recorded', estimated: 'Estimated', mixed: 'Recorded + estimated' }

function progressionPanel({ progression }) {
  if (!progression?.rows.length) return ''
  const { duration, rows } = progression
  const groups = rows.map(({ name, source, values }) => {
    const same = values.every((value) => value === values[0])
    return `<tbody>
      <tr><th colspan="3" scope="rowgroup"><span>${esc(name)}</span>
        <small class="${esc(source)}">${progressSources[source]}</small></th></tr>
      <tr>${same ? `<td colspan="3">${esc(values[0])}</td>` : values.map((value) => `<td>${esc(value)}</td>`).join('')}</tr>
    </tbody>`
  })
  return `<details class="plan-progression">
    <summary>Progression · ${esc(duration)} min</summary>
    <p>Both teams keep recorded counts, even zero. Estimates use role and farming pace. The simulation buys recorded gear first, then fills open slots in order.</p>
    <p>The fight uses these estimates. Stat changes and applied builds only use recorded progress.</p>
    <table aria-label="Progression at minute ${esc(duration)}">
      <thead><tr><th scope="col">Conservative</th><th scope="col">Typical</th><th scope="col">Strong</th></tr></thead>
      ${groups.join('')}
    </table>
  </details>`
}

function loadoutSummary(counts) {
  if (!counts) return ''
  const count = (n, label) => `${n} ${label}${n === 1 ? '' : 's'}`
  const fields = [
    count(counts.eternal, 'Eternal'),
    count(counts.blessings, 'blessing pair'),
    count(counts.augment, 'augment'),
    count(counts.crest, 'crest'),
  ]
  return `<p class="plan-coverage">Tested ${fields.join(' · ')}</p>`
}

function scorePanel(db, match, seat, plan, start, showing, goal) {
  const { search: result } = plan
  const { tested, itemSets, trials, before, after, focusSeats, filled, changed, comparisons } = result
  const initial = comparisons.find((row) => row.initial)
  const excluded = comparisons.find((row) => !row.eligible && row.wins > after.wins)
  const status = changed
    ? changesFrom(initial.player, plan.player, initial.futureCrest, plan.futureCrest)
    : excluded
      ? 'No better build met the profile target'
      : 'No better build found'
  const line = (key, label) =>
    `<div><span>${label}</span><b>${score(before[key])} → ${score(after[key])}</b></div>`
  const group = focusSeats.map((i) => esc(db.heroes.get(match.players[i].hero)?.name ?? 'Sample')).join(' · ')
  const focus = match.fight.group?.seats.includes(seat) ? 'Selected fight' : 'Duel'
  return `<section class="plan-scores">
    <strong role="status">${status}</strong>
    <small>5v5 wins · ${start} → Recommended</small>
    <div class="plan-wins"><span>Level 18</span><b>${before.wins}/${trials} → ${after.wins}/${trials}</b></div>
    ${before.draws || after.draws ? line('draws', '5v5 draws') : ''}
    ${changed && before.wins === after.wins ? `<p>Wins tied. ${after.draws > before.draws ? 'Fewer losses decided the result.' : 'The recommended build scored higher.'}</p>` : ''}
    ${excluded ? `<p>A build with ${excluded.wins}/${trials} wins fell below the ${goalLabels[goal] ?? 'profile'} target.</p>` : ''}
    ${loadoutSummary(result.loadouts)}
    ${result.tournament ? `<p>Tested ${result.tournament} ${result.tournament === 1 ? 'build' : 'builds'} based on tournament finalists.</p>` : ''}
    ${result.fights ? `<p data-fight-counts>Fights · ${result.fights.simulated} simulated · ${result.fights.reused} reused</p>` : ''}
    ${comparisonList(db, result, start, showing)}
    <details class="plan-method">
      <summary>Fight details</summary>
      ${line('team', '5v5 score')}${line('focus', focus)}
      <p>${itemSets} item ${itemSets === 1 ? 'set' : 'sets'} tested across ${tested} builds. We combine promising choices and retest the finalists. The search covers a sample of possible builds.</p>
      ${result.fights ? '<p>Fight counts include 5v5 and focused fights in both rounds. Only identical fights can reuse saved results.</p>' : ''}
      ${result.tournament ? '<p>Tournament builds compete in your match. Their published scores carry no weight.</p>' : ''}
      <p>Half the trials use typical progress. The other half split evenly between conservative and strong progress.</p>
      <p>${group}. We rank builds by 5v5 wins, then draws and fight scores. Scores combine results, survivors and health on a scale of 0–100.</p>
      ${result.goalFloor ? `<p>To earn a recommendation, a build must keep at least ${Math.round(result.goalFloor * 100)}% of the starting build’s estimated profile value with typical progress on both teams.</p>` : ''}
      <p>We projected gear or choices for ${filled} other players and sampled ${result.sampled} missing heroes. Leads at the time limit count as wins. These fights can’t predict the whole match.</p>
    </details>
  </section>
  <div class="plan-showing" tabindex="-1">${
    showing.recommended
      ? `<strong>Recommended build${showing.reference ? ' · Current gear' : ''}</strong>${showing.community ? coreBadge : ''}`
      : `<strong>Preview · ${rowName(showing, comparisons.indexOf(showing), start)}</strong><button class="link" data-plan-action="best">Back to best</button>
    <span class="preview-outcome">${showing.community ? `${coreBadge} ` : ''}${showing.wins}/${trials} wins · 5v5 score ${score(showing.team)} · ${focus} ${score(showing.focus)}${showing.eligible ? '' : ' · Below profile target'}</span>`
  }
  ${showing.tournament ? `<span class="preview-outcome">${tournamentSource(db, showing.tournament)}</span>` : ''}
  </div>${progressionPanel(showing)}${observedCore(db, showing.community)}`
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

export function visibleBuild(plan, preview) {
  return preview ?? plan.search?.comparisons.find((row) => row.recommended) ?? plan
}

export function previewPlan(db, context, plan, original, fresh = false, goal = plan.goal, preview) {
  const { match, seat } = context
  const saved = match.players[seat]
  const guide = profileGuide(db, context)
  const showing = visibleBuild(plan, preview)
  const p = showing.player
  const openKeys = buildKeys.filter((k) => !pickValue(saved, k) && pickValue(p, k))
  const names = choiceNames(db, p)
  const initial = plan.search?.comparisons.find((row) => row.initial).player
  const previous = initial && choiceNames(db, initial)
  const prior = (key) => {
    if (!initial || pickValue(initial, key) === pickValue(p, key)) return ''
    const old = itemKeys.includes(key) ? db.items.get(initial.items[key]) : previous[key]
    return old ? `<span class="tip was">Was ${esc(old.name)}</span>` : ''
  }
  const items = p.items.map((id) => db.items.get(id))
  const cost = items.reduce((sum, item, i) => sum + (saved.items[i] ? 0 : (item?.cost ?? 0)), 0)
  const reason = (key) => (openKeys.includes(key) ? (showing.reasons[key] ?? 'In current build') : 'Recorded')
  const same = (key) => pickValue(original, key) === pickValue(p, key)
  const kept = original.planned && Object.keys(original.planned).every(same)
  const display = (key, entry) => `<div class="plan-choice">
    ${choiceArt(key, entry)}
    <div><small>${labels[key]}</small><b>${esc(entry?.name ?? 'Open')}</b>${prior(key)}
      ${entry && reason(key) ? `<span class="${openKeys.includes(key) ? 'tip' : 'fixed'}">${esc(reason(key))}</span>` : ''}</div></div>`
  const early = earlyPurchases(db, seat === 0 ? { ...saved, role: match.role } : saved, match.fight.minute)
  const list = items
    .map((item, i) =>
      item
        ? `<div class="plan-item">
    ${art(item)}<div><b>${i + 1} · ${esc(item.name)}</b>${prior(String(i))}
    ${!saved.items[i] && !showing.reference && early(item) ? `<span class="early-buy">${plan.search ? 'Stacks' : 'Buy early'} · ${esc(growthNote(item.id))}</span>` : ''}
    <span class="${saved.items[i] ? 'fixed' : 'tip'}">${esc(reason(String(i)) ?? item.hint)}</span></div></div>`
        : '',
    )
    .join('')
  const status = (preview ?? plan).futureCrest
  const nextCrest = db.items.get(status?.id)
  const base = initial ?? plan.player
  const reviewed =
    !fresh &&
    original.planned &&
    Object.keys(original.planned).every((k) => pickValue(original, k) === pickValue(base, k))
  const start = reviewed ? 'Current build' : 'Quick build'
  const canTest = (openKeys.length > 0 || plan.futureCrest) && !plan.search
  const locked = !fresh && saved.items.every(Boolean)
  const compareButton =
    fresh || buildKeys.some((k) => pickValue(saved, k))
      ? `<button data-plan-action="fresh">${fresh ? 'Back to current build' : 'Compare from scratch'}</button>`
      : ''
  const options = []
  const button = (key, title, css = 'secondary') =>
    `<button class="${css}" data-apply="${key}">${title}</button>`
  if (!fresh && openKeys.length) {
    const pending = openKeys.filter((k) => !same(k))
    const draft = pending.some((k) => draftKeys.includes(k))
    const gear = pending.some((k) => itemKeys.includes(k))
    if (draft && (gear || pending.includes('crest'))) options.push(button('draft', 'Draft only'))
    if (gear && (draft || pending.includes('crest'))) options.push(button('items', 'Items only'))
    if (pending.length) options.push(button('all', original.planned ? 'Update build' : 'Fill gaps', 'primary'))
  }
  return `<div class="plan-content">
    <div class="plan-top">
      <small>Build profile</small>
      <span class="plan-cost"><small>${fresh ? 'Full build' : openKeys.length ? 'Open slots' : 'Build complete'}</small>
        <b class="cost">${icon('coin', 15)}${cost.toLocaleString('en')} gold</b></span>
    </div>
    <div class="plan-config">
      ${choiceButton('Build profile', 'data-plan-profile', { fit: 'Hero fit', ...goalLabels }, goal, undefined, guide)}
      ${canTest ? `<button class="simulate-plan" data-plan-action="search">${icon('In game', 16)}Find best build</button>` : ''}
    </div>
    ${profileHint(guide, goal)}
    ${locked || fresh ? `<div class="plan-manage plan-scope"><span>${locked ? 'Six items fixed' : 'Preview only'}</span>${compareButton}</div>` : ''}
    ${profileTips[goal] ? `<p class="tip profile-tip">${profileTips[goal]}</p>` : ''}
    ${plan.search ? scorePanel(db, match, seat, plan, start, showing, goal) : ''}
    <div role="status" data-plan-progress>${
      canTest
        ? `<b>${start}</b> · No simulation yet
      <p class="tip">Find best build tests ${locked ? 'only open draft and crest choices' : 'item sets with different Eternals, blessings, augments and crests'} against the same opponents. Recorded picks stay in place.</p>`
        : ''
    }</div>
    ${!fresh && !openKeys.length && !plan.futureCrest ? '<p class="tip">All picks are recorded. Compare a fresh build or choose a swap in the item list.</p>' : ''}
    ${synergyPanel(showing)}
    ${gearReport(db, p.hero, showing.gear, true)}
    ${purchasePanel(db, p.items, saved.items)}
    <div class="plan-items">${list}</div>
    ${display('crest', names.crest)}
    ${nextCrest ? `<p class="next-crest">${art(nextCrest, 'crest')}<span>Evolve toward <b>${esc(nextCrest.name)}</b><span class="tip">${esc(status.reason)}</span></span></p>` : ''}
    <div class="plan-choices">${draftKeys.map((k) => display(k, names[k])).join('')}</div>
    ${deltas(db, original, p)}
    <details class="save-preview"></details>
    <div class="plan-manage">
      ${!fresh && !locked ? compareButton : ''}
      ${!fresh && original.planned ? `<button data-plan-action="replan">Refresh suggestions</button>${kept ? button('record', 'Record current picks', 'link') : ''}${button('clear', 'Clear suggestions', 'link')}` : ''}
    </div>
  </div>${options.length ? `<div class="plan-actions">${options.join('')}</div>` : ''}`
}
