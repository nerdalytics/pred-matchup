import { choiceButton } from './choices.js'
import { coverageFor, coverageLabels, questionLinks } from './coverage-view.js'
import { categoryIcon, icon } from './icons.js'
import { stackNote, campLeaders, perkNote } from './stacking.js'
import { searchText } from './match.js'
import { abilities, format, stats } from './stats.js'
import { art, esc } from './ui.js'

const categories = {
  item: 'Items',
  crest: 'Crests',
  hero: 'Heroes',
  ability: 'Abilities',
  augment: 'Augments',
  eternal: 'Eternals',
  minor: 'Blessings',
}
const filters = { all: 'All icons', stacks: 'Stacking', ...categories, growth: 'Stacking items' }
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
  function add(kind, entry, owner = '', details = '', fields = {}) {
    const { name, hint, text, roles, tags, builds } = entry
    const type = [owner, label[kind], details].filter(Boolean).join(' · ')
    const description = text || hint || ''
    const parts = [
      name,
      type,
      categories[kind],
      description,
      ...(roles ?? []),
      ...(tags ?? []),
      ...(builds ?? []),
      ...(fields.effects ?? []).flatMap((e) => [e.name, e.text]),
      ...(fields.stats ?? []).map(([key]) => stats[key]),
      fields.note && 'stacking stacks',
      fields.note,
      entry.evolvesFrom && 'evolves from',
      ...(fields.components ?? []).map((part) => part.name),
      fields.fee && `${fields.fee} gold`,
      fields.extra,
    ]
    const search = searchText(parts.filter(Boolean).join(' '))
    groups[kind].push({ kind, entry, type, description, search, ...fields })
  }
  for (const entry of db.items.values()) {
    const { id, tier, evolvesFrom } = entry
    const recipe = db.recipes[id]
    const rank = evolvesFrom ? 'Evolved' : recipe?.tier ? `Tier ${recipe.tier}` : ''
    const parts = evolvesFrom ? [evolvesFrom] : recipe?.parts
    add(tier === 'crest' ? 'crest' : 'item', entry, '', rank, {
      stats: Object.entries(db.itemStats[id] ?? {}),
      effects: db.modifiers[id],
      components: parts?.map((part) => db.items.get(part)).filter(Boolean),
      fee: parts?.length && recipe?.fee,
      note: stackNote(id),
      extra: id === 'manta-scythe' ? campLeaders : '',
    })
  }
  for (const hero of db.heroes.values()) {
    add('hero', hero, '', hero.roles.join(' / '))
    for (const [slot, entry] of Object.entries(db.abilities[hero.id]))
      add('ability', entry, hero.name, abilities[slot], { note: stackNote(`${hero.id}.${slot}`) })
    for (const entry of db.augments[hero.id]) add('augment', entry, hero.name, '', { note: perkNote(entry) })
  }
  for (const eternal of db.eternals.values()) {
    const perks = db.blessings.eternals[eternal.id]
    const major = { ...eternal, text: perks.text }
    add('eternal', major, '', '', { note: perkNote(major) })
    for (const entry of perks.minor.flat()) add('minor', entry, eternal.name, '', { note: perkNote(entry) })
  }
  return Object.values(groups).flatMap((rows) =>
    rows.sort((a, b) => a.entry.name.localeCompare(b.entry.name, 'en')),
  )
}

export function findIcons(rows, kind, query) {
  const terms = query.split(/\s+/).map(searchText).filter(Boolean)
  return rows.filter(
    (row) =>
      (kind === 'all' ||
        row.kind === kind ||
        (row.note && (kind === 'stacks' || (kind === 'growth' && row.kind === 'item')))) &&
      terms.every((part) => row.search.includes(part)),
  )
}

function recipeLinks({ entry, components, fee }) {
  if (!components?.length) return ''
  const heading = entry.evolvesFrom ? 'Evolves from' : 'Recipe'
  const combine = fee ? `<span class="cost">+ ${icon('coin', 14)}${fee.toLocaleString('en')} gold</span>` : ''
  const buttons = components.map((part) => {
    const price = part.cost.toLocaleString('en')
    return `<button type="button" data-recipe-item="${esc(part.id)}" aria-label="${esc(part.name)}" aria-description="${price} gold">
      ${art(part, 'item')}<span>${esc(part.name)}</span><span class="cost">${icon('coin', 13)}${price}</span>
    </button>`
  })
  return `<h4 class="icon-recipe-title">${heading}${combine}</h4>
    <div class="icon-recipe">${buttons.join('<span aria-hidden="true">+</span>')}</div>`
}

export function iconDetails(row) {
  const { entry, type, description, effects, note } = row
  const review = ['augment', 'minor', 'eternal'].includes(row.kind) && coverageFor(row.kind, entry)
  const lines = row.stats
    ?.map(
      ([key, value]) =>
        `<div><dt>${esc(stats[key] ?? key)}</dt><dd>${esc(format(key, value, true))}</dd></div>`,
    )
    .join('')
  return `<div class="icon-title">${art(entry, row.kind)}<div><small>${esc(type)}</small>
    <h3>${esc(entry.name)}</h3>
    ${entry.cost ? `<span class="cost">${icon('coin', 15)}${entry.cost.toLocaleString('en')} gold</span>` : ''}</div></div>
    ${description && description !== note ? `<p${effects?.length ? ' class="tip"' : ''}>${esc(description)}</p>` : ''}
    ${note ? `<p class="icon-growth"><strong>Stacking</strong> · ${esc(note)}</p>` : ''}
    ${review ? `<p class="tip icon-review"><strong>${icon('help', 16)}Fight model · ${coverageLabels[review.status]}</strong>${esc(review.note)}${questionLinks(row.kind,entry.id)}</p>` : ''}
    ${row.extra ? `<p>${esc(row.extra)}</p>` : ''}
    ${lines ? `<dl>${lines}</dl>` : ''}
    ${recipeLinks(row)}
    ${(effects ?? []).map((effect) => `<h4>${esc(effect.name)}</h4><p>${esc(effect.text)}</p>`).join('')}`
}

export function isIconRoute(hash) {
  return /^#(?:icons(?:\/item\/[a-z0-9-]+)?|stacks)$/.test(hash)
}

// Navigation belongs to this tab, independent of the selected player and the
// shareable match. Keep the grid mounted while inspecting a recipe.
export function createGallery(db) {
  const catalog = galleryEntries(db)
  const items = new Map(catalog.filter((row) => row.kind === 'item').map((row) => [row.entry.id, row]))
  const root = document.createElement('div')
  root.className = 'icon-catalog'
  root.innerHTML = `
    <div class="icon-browser">
      <div class="icon-tools">
        <label class="search">${icon('search', 18)}<input type="search" aria-label="Search icons" placeholder="Name, hero or effect" autocomplete="off"></label>
        <div>${choiceButton('Icon category', 'data-category', filters, 'all')}
          <button type="button" class="icon-names" aria-label="Names" title="Toggle icon names" aria-pressed="false">${icon('label', 16)}<span>Names</span></button>
          <output aria-live="polite"></output></div>
      </div>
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
  const back = detail.querySelector('[data-back]')
  const parent = detail.querySelector('[data-parent]')
  const steps = detail.querySelector('.icon-steps')
  const info = detail.querySelector('.icon-info')
  const fresh = (kind = 'all') => ({ kind, query: '', labels: false, offset: 0, trail: [], depth: 0 })
  let rows, state, pendingLink
  function render() {
    rows = findIcons(catalog, state.kind, state.query)
    category.querySelector('svg:first-child')?.remove()
    category.insertAdjacentHTML('afterbegin', categoryIcon(state.kind, 17))
    browser.querySelector('output').textContent = rows.length.toLocaleString('en')
    let index = 0
    list.querySelector('.icon-groups').innerHTML =
      Object.entries(categories)
        .map(([kind, heading]) => {
          const group = rows.filter((row) => row.kind === kind)
          if (!group.length) return ''
          const buttons = group.map((row) => {
            const name = esc(row.entry.name)
            return `<button data-index="${index++}" title="${name}" aria-label="${name} · ${esc(row.type)}">
          ${art(row.entry, row.kind)}<span class="icon-name">${name}</span></button>`
          })
          return `<section><h3>${categoryIcon(kind, 16)}${heading} <small>${group.length}</small></h3><div class="icon-grid">${buttons.join('')}</div></section>`
        })
        .join('') || '<p>No matching icons. Try another name or category.</p>'
    list.scrollTop = 0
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
  }
  field.oninput = category.onchange = () => {
    state.query = field.value
    state.kind = category.value
    state.offset = 0
    state.selected = undefined
    render()
  }
  category.addEventListener('change', () => remember())
  list.onclick = (event) => {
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
    const bookmark = restore ? history.state?.icons : undefined
    const fromTab = push && !stacks && state
    const next = fromTab
      ? { ...state, depth: 0 }
      : (bookmark ?? fresh(stacks || location.hash === '#stacks' ? 'stacks' : 'all'))
    const refresh = !state || next.kind !== state.kind || next.query !== state.query
    state = next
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
    root.remove()
  }
  return { root, mount, leave, results: () => up(state.trail.length) }
}
