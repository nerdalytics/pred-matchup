import { choiceButton } from './choices.js'
import { coverageFor, coverageLabels, questionLinks } from './coverage-view.js'
import { categoryIcon, icon } from './icons.js'
import { activeFilters, filterGroups, findIcons, openIconFilters } from './gallery-filters.js'
import { shopClass } from './item-classes.js'
import { damageTypes, damageTriggers, itemDamage } from './item-damage.js'
import { galleryGroups, sectionMarkup } from './gallery-groups.js'
import { sortOptions } from './gallery-sort.js'
import { purchaseCosts } from './purchase-costs.js'
import { stackLimit, stackNote, campLeaders, perkNote } from './stacking.js'
import { searchText } from './match.js'
import { art, esc, stackDescription } from './ui.js'
import { utilityIcons } from './utility-icons.js'
import { abilities, format, stats } from './stats-view.js'

export { findIcons }

const categories = {
  item: 'Items',
  crest: 'Crests',
  hero: 'Heroes',
  ability: 'Abilities',
  augment: 'Augments',
  eternal: 'Eternals',
  minor: 'Blessings',
}
const filters = {
  all: 'All icons',
  stacks: 'Stacking',
  ...categories,
  growth: 'Stacking items',
  charges: 'Charges',
  combat: 'Combat counters',
}
const label = {
  item: 'Item',
  crest: 'Crest',
  hero: 'Hero',
  ability: 'Ability',
  augment: 'Augment',
  eternal: 'Eternal',
  minor: 'Minor blessing',
}

// Keep each owner even if the same artwork is used by more than one perk.
export function galleryEntries(db) {
  const groups = Object.fromEntries(Object.keys(categories).map((kind) => [kind, []]))
  function add(kind, entry, owner, details = '', fields = {}) {
    const { name, hint, text, roles, tags, builds } = entry
    const type = [owner?.name, label[kind], details, fields.itemClass].filter(Boolean).join(' · ')
    const description = text || hint || ''
    const counter = kind === 'item' || kind === 'crest' ? stackLimit(entry.id) : undefined
    const damage = kind === 'item' || kind === 'crest' ? itemDamage[entry.id] : undefined
    const parts = [
      name,
      type,
      categories[kind],
      fields.group,
      fields.itemClass === 'Sharpshooter' && 'marksman',
      entry.aliases,
      description,
      ...(roles ?? []),
      ...(tags ?? []),
      ...(builds ?? []),
      ...(fields.effects ?? []).flatMap((e) => [e.name, e.text]),
      ...(fields.stats ?? []).map(([key]) => stats[key]),
      fields.note && 'stacking stacks',
      fields.note,
      counter?.type && counter.label,
      entry.evolvesFrom && 'evolves from',
      ...(fields.components ?? []).map((part) => part.name),
      fields.fee && `${fields.fee} gold`,
      fields.extra,
      ...(damage ?? []).flatMap(({ type, triggers, text }) => [
        damageTypes[type],
        ...triggers.map((key) => damageTriggers[key]),
        text,
      ]),
    ]
    // Keep field boundaries so the end of "Megacosm" and the start of
    // "Item" never combine to match "smite".
    const search = parts.filter(Boolean).map(searchText).join(' ')
    groups[kind].push({ kind, entry, type, description, search, owner, counter, damage, ...fields })
  }
  const paths = new Map()
  for (const { start, middle, finals } of db.crestPaths)
    for (const id of [start, middle, ...finals]) paths.set(id, db.items.get(start))
  for (const entry of db.items.values()) {
    const { id, tier, evolvesFrom } = entry
    const recipe = db.recipes[id]
    const rank = evolvesFrom ? 'Evolved' : recipe?.tier ? `Tier ${recipe.tier}` : ''
    const parts = evolvesFrom ? [evolvesFrom] : recipe?.parts
    const path = paths.get(id)
    add(tier === 'crest' ? 'crest' : 'item', entry, undefined, rank, {
      group: path?.name ?? rank,
      itemClass: shopClass.get(id),
      portrait: path,
      purchase: purchaseCosts(db, id),
      stats: Object.entries(db.itemStats[id] ?? {}),
      effects: db.modifiers[id],
      components: parts?.map((part) => db.items.get(part)).filter(Boolean),
      fee: parts?.length && recipe?.fee,
      note: stackNote(id),
      extra: id === 'manta-scythe' ? campLeaders : '',
    })
  }
  for (const entry of utilityIcons)
    add('item', entry, undefined, entry.group, { group: entry.group, utility: true, note: entry.note })
  for (const hero of db.heroes.values()) {
    add('hero', hero, undefined, hero.roles.join(' / '), { heroStats: db.heroStats[hero.id] })
    for (const [slot, entry] of Object.entries(db.abilities[hero.id]))
      add('ability', entry, hero, abilities[slot], {
        note: stackNote(`${hero.id}.${slot}`),
        slot,
        combat: db.combat[hero.id]?.[slot],
      })
    for (const entry of db.augments[hero.id]) add('augment', entry, hero, '', { note: perkNote(entry) })
  }
  for (const eternal of db.eternals.values()) {
    const perks = db.blessings.eternals[eternal.id]
    const major = { ...eternal, text: perks.text }
    add('eternal', major, undefined, perks.group, { group: perks.group, note: perkNote(major) })
    for (const [index, choices] of perks.minor.entries())
      for (const entry of choices)
        add('minor', entry, eternal, `Row ${index + 1}`, { blessingRow: index + 1, note: perkNote(entry) })
  }
  return Object.values(groups).flatMap((rows) =>
    rows.sort((a, b) => a.entry.name.localeCompare(b.entry.name, 'en')),
  )
}

function damageDetails({ damage }) {
  if (!damage) return ''
  return damage
    .map(({ type, triggers, text }) => {
      const trigger = triggers.map((key) => damageTriggers[key]).join(' or ')
      return `<div class="icon-damage ${type}"><strong>${damageTypes[type]}</strong> · ${trigger}<p>${esc(text)}</p></div>`
    })
    .join('')
}

function recipeLinks({ entry, components, fee }) {
  if (!components?.length) return ''
  const heading = entry.evolvesFrom ? 'Evolves from' : 'Recipe'
  const combine = fee ? `<span class="cost">+ ${icon('coin', 14)}${fee.toLocaleString('en')} gold</span>` : ''
  const buttons = components.map((part) => {
    const price = part.cost.toLocaleString('en')
    return `<button type="button" data-recipe-item="${esc(part.id)}" aria-label="${esc(part.name)}"${stackDescription(part.id, `${price} gold`)}>
      ${art(part, 'item')}<span>${esc(part.name)}</span><span class="cost">${icon('coin', 13)}${price}</span>
    </button>`
  })
  return `<h4 class="icon-recipe-title">${heading}${combine}</h4>
    <div class="icon-recipe">${buttons.join('<span aria-hidden="true">+</span>')}</div>`
}

function fightNote({ kind, entry }) {
  const review = coverageFor(kind, entry)
  return `<p class="tip icon-review"><strong>${icon('help', 16)}Fight model · ${coverageLabels[review.status]}</strong>${esc(review.note)}${questionLinks(kind, entry.id)}</p>`
}

export function iconDetails(row) {
  const { entry, type, description, effects, note, counter } = row
  const lines = row.stats
    ?.map(
      ([key, value]) =>
        `<div><dt>${esc(stats[key] ?? key)}</dt><dd>${esc(format(key, value, true))}</dd></div>`,
    )
    .join('')
  return `<div class="icon-title">${art(entry, row.kind)}<div><small>${esc(type)}</small>
    <h3>${esc(entry.name)}</h3>
    ${entry.cost || (row.utility && entry.cost === 0) ? `<span class="cost">${icon('coin', 15)}${entry.cost.toLocaleString('en')} gold</span>` : ''}
    ${counter?.type ? `<span class="icon-counter ${counter.type}">${categoryIcon(counter.type, 15)}${esc(counter.label)}</span>` : ''}</div></div>
    ${description && description !== note ? `<p${effects?.length ? ' class="tip"' : ''}>${esc(description)}</p>` : ''}
    ${note ? `<p class="icon-growth"><strong>Stacking</strong> · ${esc(note)}</p>` : ''}
    ${['augment', 'minor', 'eternal'].includes(row.kind) ? fightNote(row) : ''}
    ${row.extra ? `<p>${esc(row.extra)}</p>` : ''}
    ${lines ? `<dl>${lines}</dl>` : ''}
    ${damageDetails(row)}
    ${recipeLinks(row)}
    ${(effects ?? []).map((effect) => `<h4>${esc(effect.name)}</h4><p>${esc(effect.text)}</p>`).join('')}
    ${row.kind === 'item' && !row.utility && counter?.type === 'charges' ? fightNote(row) : ''}`
}

export function isIconRoute(hash) {
  return /^#(?:icons(?:\/item\/[a-z0-9-]+)?|stacks)$/.test(hash)
}

// Navigation belongs to this tab, independent of the selected player and the
// shareable match. Keep the grid mounted while inspecting a recipe.
export function createGallery(db) {
  const catalog = galleryEntries(db)
  const groups = filterGroups(catalog, categories)
  const items = new Map(catalog.filter((row) => row.kind === 'item').map((row) => [row.entry.id, row]))
  const root = document.createElement('div')
  root.className = 'icon-catalog'
  root.innerHTML = `
    <div class="icon-browser">
      <div class="icon-tools">
        <label class="search">${icon('search', 18)}<input type="search" aria-label="Search icons" placeholder="Name, hero or effect" aria-description="Use AND or OR between search terms" autocomplete="off"></label>
        <div>${choiceButton('Icon category', 'data-category', filters, 'all')}
          <button type="button" class="icon-filter" aria-label="Filter icons" title="Filter icons" aria-haspopup="dialog">${icon('filters', 17)}<span>Filters</span></button>
          <button type="button" class="icon-names" aria-label="Names" title="Toggle icon names" aria-pressed="false">${icon('label', 16)}<span>Names</span></button>
          <output aria-live="polite"></output></div>
      </div>
      <div class="icon-selected"></div>
      <div class="icon-results" aria-label="Matching icons"><div class="icon-groups"></div></div>
    </div>
    <div class="icon-detail" hidden>
      <div class="icon-actions">
        <button class="link" data-back>${icon('grid', 17)} Results</button>
        <button class="link" data-parent hidden>${icon('arrow', 18)}<span></span></button>
        <div class="icon-steps">
          <span></span>
          <button aria-label="Previous icon" data-step="-1">${icon('arrow', 18)}</button>
          <button aria-label="Next icon" data-step="1">${icon('arrow', 18)}</button>
        </div>
      </div>
      <div class="icon-info" tabindex="-1" aria-live="polite"></div>
    </div>`
  const browser = root.querySelector('.icon-browser')
  const detail = root.querySelector('.icon-detail')
  const list = browser.querySelector('.icon-results')
  const field = browser.querySelector('input')
  const category = browser.querySelector('[data-category]')
  const names = browser.querySelector('.icon-names')
  const filter = browser.querySelector('.icon-filter')
  const chips = browser.querySelector('.icon-selected')
  const back = detail.querySelector('[data-back]')
  const parent = detail.querySelector('[data-parent]')
  const steps = detail.querySelector('.icon-steps')
  const info = detail.querySelector('.icon-info')
  const fresh = (kind = 'all') => ({
    kind,
    query: '',
    selectedFilters: [],
    mode: 'and',
    labels: false,
    offset: 0,
    trail: [],
    depth: 0,
    sorts: {},
    itemGrouping: 'tier',
    hidden: [],
    searchHidden: [],
  })
  // Each category has independent sort controls. Filtering must not remove
  // a selected attribute just because no match currently has that stat.
  const options = Object.fromEntries(
    Object.entries(Object.groupBy(catalog, (row) => row.kind)).map(([kind, entries]) => [
      kind,
      sortOptions(entries),
    ]),
  )
  let rows, state, pendingLink, sections
  // A search also finds icons in folded groups. Only fold the current
  // matches until the query changes, leaving the user's normal view intact.
  const hiddenGroups = () => (state.query.trim() || state.selectedFilters.length ? 'searchHidden' : 'hidden')
  const viewKey = (view) =>
    JSON.stringify([
      view.kind,
      view.query,
      view.selectedFilters,
      view.mode,
      view.sorts,
      view.itemGrouping,
      view.hidden,
      view.searchHidden,
    ])
  function render() {
    const matches = findIcons(catalog, state.kind, state.query, state)
    chips.innerHTML = activeFilters(groups, state)
    filter.classList.toggle('active', !!state.selectedFilters.length)
    filter.setAttribute('aria-description', `${state.selectedFilters.length} active filters`)
    category.querySelector('svg:first-child')?.remove()
    category.insertAdjacentHTML('afterbegin', categoryIcon(state.kind, 17))
    browser.querySelector('output').textContent = matches.length.toLocaleString('en')
    rows = []
    sections = galleryGroups(matches, state.sorts, state.itemGrouping)
    list.querySelector('.icon-groups').innerHTML =
      sections
        .map((section) =>
          sectionMarkup(
            section,
            categories[section.kind],
            options[section.kind],
            state[hiddenGroups()],
            rows,
          ),
        )
        .join('') || '<p>No matching icons. Try another search or clear filters.</p>'
    list.scrollTop = 0
  }

  function changeSection(control) {
    const kind = control.closest('section').dataset.iconSection
    const section = sections.find((s) => s.kind === kind)
    const group = control.closest('[data-icon-group]')
    const groupIndex = group && section.groups.findIndex((g) => g.id === group.dataset.iconGroup)
    const hidden = hiddenGroups()
    let focus
    if (control.dataset.itemGrouping) {
      state.itemGrouping = control.dataset.itemGrouping
      focus = `[data-item-grouping="${state.itemGrouping}"]`
    } else if (control.matches('summary, [data-icon-fold]')) {
      const ids = group ? [group.dataset.iconGroup] : section.groups.map((g) => g.id)
      const close = ids.some((id) => !state[hidden].includes(id))
      state[hidden] = state[hidden].filter((id) => !ids.includes(id))
      if (close) state[hidden].push(...ids)
      focus = group ? 'summary' : '[data-icon-fold]'
    } else {
      const direction = control.hasAttribute('data-icon-direction')
      state.sorts[kind] = direction ? { key: section.key, reverse: !section.reverse } : { key: control.value }
      focus = direction ? '[data-icon-direction]' : '[data-icon-sort]'
    }
    const offset = list.scrollTop
    state.selected = undefined
    render()
    const updated = list.querySelector(`[data-icon-section="${kind}"]`)
    const target = group ? updated.querySelectorAll('summary')[groupIndex] : updated.querySelector(focus)
    list.scrollTop = offset
    target.focus({ preventScroll: true })
    capture()
  }

  // A recipe can point outside the current filter. Store the result index
  // separately from the trail of component IDs, including the exact button
  // used when the same component occurs twice.
  const rowFor = (page) => (page.id ? items.get(page.id) : rows[page.index])
  function remember(push = false) {
    clearTimeout(pendingLink)
    const row = state.trail.length && rowFor(state.trail.at(-1))
    const hash =
      row?.kind === 'item' ? `#icons/item/${row.entry.id}` : state.kind === 'stacks' ? '#stacks' : '#icons'
    if (push) history.pushState({ icons: state }, '', hash)
    else history.replaceState({ icons: state }, '', hash)
  }

  function capture() {
    const current = state.trail.at(-1)
    if (current) current.top = info.scrollTop
    else state.offset = list.scrollTop
    remember()
  }

  function show(focus = true) {
    const current = state.trail.at(-1)
    browser.hidden = !!current
    detail.hidden = !current
    if (!current) {
      const selected = list.querySelector(`[data-index="${state.selected}"]`)
      list.scrollTop = state.offset
      if (state.center && selected) {
        const item = selected.getBoundingClientRect()
        list.scrollTop += item.top - list.getBoundingClientRect().top + (item.height - list.clientHeight) / 2
        state.center = false
      }
      if (focus) selected?.focus({ preventScroll: true })
      return
    }
    const previous = state.trail.at(-2)
    parent.hidden = !previous
    steps.hidden = !!previous
    if (previous) {
      const title = rowFor(previous).entry.name
      parent.querySelector('span').textContent = title
      parent.setAttribute('aria-label', `Back to ${title}`)
    } else {
      steps.querySelector('span').textContent = `${current.index + 1} / ${rows.length}`
      for (const button of steps.querySelectorAll('button')) button.disabled = rows.length < 2
    }
    info.innerHTML = iconDetails(rowFor(current))
    info.scrollTop = current.top
    if (focus) {
      const component = info.querySelectorAll('[data-recipe-item]')[current.part]
      ;(component ?? (previous ? parent : back)).focus({ preventScroll: true })
    }
  }

  function visit(page) {
    capture()
    state.trail.push({ ...page, top: 0 })
    state.depth++
    remember(true)
    show()
  }

  function up(count) {
    if (!count) return
    // A cold deep link or a restored tab may have no browser entries for
    // earlier levels. Never send the user off-site to reach the grid.
    if (state.depth >= count) return history.go(-count)
    state.trail.splice(-count)
    state.depth = 0
    remember()
    show()
  }

  function step(delta) {
    if (state.trail.length !== 1 || rows.length < 2) return
    const index = (state.trail[0].index + rows.length + delta) % rows.length
    state.trail[0] = { index, top: 0 }
    // Holding an arrow key can exceed WebKit’s history write rate.
    // Paint every step and update the link once navigation settles.
    clearTimeout(pendingLink)
    pendingLink = setTimeout(remember, 180)
    show(false)
  }
  names.onclick = () => {
    state.labels = list.classList.toggle('show-names')
    names.setAttribute('aria-pressed', String(state.labels))
    capture()
  }
  function updateFilters({ selectedFilters, mode = state.mode }) {
    state.selectedFilters = selectedFilters
    state.mode = mode
    refreshResults()
    remember()
  }
  filter.onclick = () => openIconFilters(root, groups, catalog, filters[state.kind], state, updateFilters)
  chips.onclick = (event) => {
    const button = event.target.closest('button')
    if (!button) return
    const key = button.dataset.removeFilter
    updateFilters({ selectedFilters: key ? state.selectedFilters.filter((id) => id !== key) : [] })
    filter.focus()
  }
  function refreshResults() {
    state.searchHidden = []
    state.query = field.value
    state.kind = category.value
    state.offset = 0
    state.selected = undefined
    render()
  }
  field.oninput = refreshResults
  category.onchange = () => {
    // A quick category selection replaces the icon type choices.
    updateFilters({ selectedFilters: state.selectedFilters.filter((id) => !id.startsWith('kind:')) })
  }
  list.onchange = (event) => {
    if (event.target.matches('[data-icon-sort]')) changeSection(event.target)
  }
  list.onclick = (event) => {
    const control = event.target.closest(
      '[data-icon-group] > summary, [data-icon-fold], [data-icon-direction], [data-item-grouping]',
    )
    if (control) {
      event.preventDefault()
      return changeSection(control)
    }
    const button = event.target.closest('[data-index]')
    if (!button) return
    state.selected = Number(button.dataset.index)
    visit({ index: state.selected })
  }
  info.onclick = (event) => {
    const button = event.target.closest('[data-recipe-item]')
    if (!button || !items.has(button.dataset.recipeItem)) return
    state.trail.at(-1).part = [...info.querySelectorAll('[data-recipe-item]')].indexOf(button)
    visit({ id: button.dataset.recipeItem })
  }
  back.onclick = () => up(state.trail.length)
  parent.onclick = () => up(1)
  for (const button of steps.querySelectorAll('button'))
    button.onclick = () => step(Number(button.dataset.step))
  detail.onkeydown = (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'Escape') return up(1)
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      step(event.key === 'ArrowLeft' ? -1 : 1)
    }
  }

  function mount(main, { push = false, stacks = false, restore = false } = {}) {
    clearTimeout(pendingLink)
    root.querySelector('.icon-filters')?.close()
    const bookmark = restore ? history.state?.icons : undefined
    const fromTab = push && !stacks && state
    const next = fromTab
      ? { ...state, depth: 0 }
      : (bookmark ?? fresh(stacks || location.hash === '#stacks' ? 'stacks' : 'all'))
    const refresh = !state || viewKey(state) !== viewKey(next)
    state = { ...fresh(), ...next }
    main.replaceChildren(root)
    field.value = state.query
    category.value = state.kind
    category.querySelector('span').textContent = filters[state.kind]
    category.setAttribute('aria-description', filters[state.kind])
    names.setAttribute('aria-pressed', String(state.labels))
    list.classList.toggle('show-names', state.labels)
    if (refresh) render()
    if (!push && !bookmark) {
      const item = items.get(location.hash.split('/')[2])
      if (item) {
        state.center = true
        state.selected = rows.indexOf(item)
        state.trail = [{ index: state.selected, top: 0 }]
      }
    }
    if (!state.trail.every(rowFor)) {
      state.trail = []
      state.depth = 0
    }
    if (!bookmark) remember(push)
    show(!push)
    window.scrollTo(0, 0)
  }

  function leave(push) {
    clearTimeout(pendingLink)
    if (push) capture()
    root.querySelector('.icon-filters')?.close()
    root.remove()
  }
  return { root, mount, leave, results: () => up(state.trail.length) }
}
