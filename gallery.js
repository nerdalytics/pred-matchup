import { choiceButton } from './choices.js'
import { icon } from './icons.js'
import { stackNote, campLeaders, perkNote } from './stacking.js'
import { searchText } from './match.js'
import { perkImage } from './perk-images.js'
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
      fields.recipe,
      fields.extra,
    ]
    const search = searchText(parts.filter(Boolean).join(' '))
    groups[kind].push({ kind, entry, type, description, search, ...fields })
  }
  for (const entry of db.items.values()) {
    const { id, tier, evolvesFrom } = entry
    const recipe = db.recipes[id]
    const rank = evolvesFrom ? 'Evolved' : recipe?.tier ? `Tier ${recipe.tier}` : ''
    const parts = recipe?.parts?.map((part) => db.items.get(part)?.name).filter(Boolean)
    const source = evolvesFrom && db.items.get(evolvesFrom)?.name
    const components = parts?.length
      ? [...parts, recipe.fee && `${recipe.fee} gold`].filter(Boolean).join(' + ')
      : ''
    add(tier === 'crest' ? 'crest' : 'item', entry, '', rank, {
      stats: Object.entries(db.itemStats[id] ?? {}),
      effects: db.modifiers[id],
      recipe: source ? `Evolves from ${source}` : components,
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

function artwork({ entry, kind }) {
  return art({ name: entry.name, image: perkImage(entry) }, kind)
}

export function iconDetails(row) {
  const { entry, type, description, effects, recipe, note } = row
  const lines = row.stats
    ?.map(
      ([key, value]) =>
        `<div><dt>${esc(stats[key] ?? key)}</dt><dd>${esc(format(key, value, true))}</dd></div>`,
    )
    .join('')
  return `<div class="icon-title">${artwork(row)}<div><small>${esc(type)}</small>
    <h3>${esc(entry.name)}</h3>
    ${entry.cost ? `<span class="cost">${icon('coin', 15)}${entry.cost.toLocaleString('en')} gold</span>` : ''}</div></div>
    ${description && description !== note ? `<p>${esc(description)}</p>` : ''}
    ${note ? `<p class="icon-growth"><strong>Stacking</strong> · ${esc(note)}</p>` : ''}
    ${row.extra ? `<p>${esc(row.extra)}</p>` : ''}
    ${lines ? `<dl>${lines}</dl>` : ''}
    ${(effects ?? []).map((effect) => `<h4>${esc(effect.name)}</h4><p>${esc(effect.text)}</p>`).join('')}
    ${recipe ? `<h4>Recipe</h4><p>${esc(recipe)}</p>` : ''}`
}

// All controls belong to the temporary sheet. No active seat or shop state
// is needed, and closing it leaves draft picks, filters and equipment intact.
export function openGallery(db, dialog, open, head, initial = 'all') {
  const catalog = galleryEntries(db)
  open(
    `${head('Icons')}
    <div class="icon-browser">
      <div class="icon-tools">
        <label class="search">${icon('search', 18)}<input type="search" aria-label="Search icons" placeholder="Search names, heroes or effects" autocomplete="off"></label>
        <div>${choiceButton('Icon category', 'data-category', filters, initial)}
          <button type="button" class="icon-names" aria-pressed="false">Names</button>
          <output aria-live="polite"></output></div>
      </div>
      <div class="icon-results" aria-label="Matching icons"></div>
    </div>
    <div class="icon-detail" hidden>
      <div class="icon-actions">
        <button class="link" data-back>‹ All results</button>
        <span></span>
        <button aria-label="Previous icon" data-step="-1">${icon('arrow', 18)}</button>
        <button aria-label="Next icon" data-step="1">${icon('arrow', 18)}</button>
      </div>
      <div class="icon-info" tabindex="-1" aria-live="polite"></div>
    </div>`,
    true,
  )
  const browser = dialog.querySelector('.icon-browser')
  const detail = dialog.querySelector('.icon-detail')
  const list = browser.querySelector('.icon-results')
  const field = browser.querySelector('input')
  const category = browser.querySelector('[data-category]')
  const names = browser.querySelector('.icon-names')
  const back = detail.querySelector('[data-back]')
  const info = detail.querySelector('.icon-info')
  let rows, current, offset
  function render() {
    rows = findIcons(catalog, category.value, field.value)
    browser.querySelector('output').textContent = rows.length.toLocaleString('en')
    let index = 0
    list.innerHTML =
      Object.entries(categories)
        .map(([kind, heading]) => {
          const group = rows.filter((row) => row.kind === kind)
          if (!group.length) return ''
          const buttons = group.map((row) => {
            const name = esc(row.entry.name)
            return `<button data-index="${index++}" title="${name}" aria-label="${name} · ${esc(row.type)}">
          ${artwork(row)}<span class="icon-name">${name}</span></button>`
          })
          return `<section><h3>${heading} <small>${group.length}</small></h3><div class="icon-grid">${buttons.join('')}</div></section>`
        })
        .join('') || '<p>No matching icons. Try another name or category.</p>'
    list.scrollTop = 0
  }
  function inspect(index) {
    current = index
    info.innerHTML = iconDetails(rows[index])
    detail.querySelector('.icon-actions span').textContent = `${index + 1} / ${rows.length}`
    for (const button of detail.querySelectorAll('[data-step]')) button.disabled = rows.length < 2
    info.scrollTop = 0
  }
  names.onclick = () => names.setAttribute('aria-pressed', String(list.classList.toggle('show-names')))
  field.oninput = category.onchange = render
  list.onclick = (event) => {
    const button = event.target.closest('[data-index]')
    if (!button) return
    offset = list.scrollTop
    browser.hidden = true
    detail.hidden = false
    inspect(Number(button.dataset.index))
    back.focus({ preventScroll: true })
  }
  back.onclick = () => {
    browser.hidden = false
    detail.hidden = true
    list.scrollTop = offset
    list.querySelector(`[data-index="${current}"]`).focus()
  }
  for (const button of detail.querySelectorAll('[data-step]'))
    button.onclick = () => inspect((current + rows.length + Number(button.dataset.step)) % rows.length)
  detail.onkeydown = (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      inspect((current + rows.length + (event.key === 'ArrowLeft' ? -1 : 1)) % rows.length)
    }
  }
  render()
}
