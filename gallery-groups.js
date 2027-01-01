import { choiceButton } from './choices.js'
import { ascendingSort, sortIcons, sortValue } from './gallery-sort.js'
import { categoryIcon, icon } from './icons.js'
import { itemClasses } from './item-classes.js'
import { roles } from './match.js'
import { art, esc, stackDescription } from './ui.js'

const itemOrder = ['Tier 3', 'Tier 2', 'Tier 1', 'Evolved', 'Potions', 'Vision', 'Jungle', 'Tonics']

// Keep one searchable record for a multi-role hero. Only the displayed
// list repeats the portrait, so each copy has its own navigation position.
export function galleryGroups(matches, sorts = {}, itemGrouping = 'tier') {
  return Object.entries(Object.groupBy(matches, (row) => row.kind)).map(([kind, entries]) => {
    const { key = 'name', reverse = false } = sorts[kind] ?? {}
    const byClass = kind === 'item' && itemGrouping === 'class'
    const groups = new Map()
    for (const row of sortIcons(entries, key, reverse)) {
      const group = byClass ? (row.itemClass ?? row.group) : row.group
      const labels = kind === 'hero' ? row.entry.roles : [group ?? row.owner.name]
      for (const name of labels) {
        if (!groups.has(name)) groups.set(name, { name, id: `${kind}:${name}`, rows: [] })
        groups.get(name).rows.push(row)
      }
    }
    const categories = byClass ? [...itemClasses, ...itemOrder] : itemOrder
    const order = kind === 'hero' ? roles : kind === 'item' ? categories : []
    const ordered = [...groups.values()].sort(
      (a, b) => order.indexOf(a.name) - order.indexOf(b.name) || a.name.localeCompare(b.name, 'en'),
    )
    return { kind, count: entries.length, groups: ordered, key, reverse, itemGrouping }
  })
}

function badge({ kind, portrait, owner }, name) {
  if (kind === 'hero') return icon(name, 19)
  if (portrait) return art(portrait, 'crest')
  if (owner) return art(owner, kind === 'minor' ? 'eternal' : 'hero')
  return ''
}

function card(row, index, key) {
  const name = esc(row.entry.name)
  const value = esc(sortValue(row, key))
  const description = row.kind === 'item' || row.kind === 'crest' ? stackDescription(row.entry.id) : ''
  return `<button data-index="${index}" title="${name}" aria-label="${name} · ${esc(row.type)}${value ? ` · ${value}` : ''}"${description}>
    ${art(row.entry, row.kind)}<span class="icon-name">${name}</span>
    ${value ? `<span class="icon-value">${value}</span>` : ''}</button>`
}

// The detail arrows use exactly the order of the open grids. Recipes can
// still link to any item through the unfiltered catalogue.
export function sectionMarkup(section, title, options, hidden, visible) {
  const { kind, groups, count, key, reverse } = section
  const ascending = ascendingSort(key) !== reverse
  const action = ascending ? 'Sort descending' : 'Sort ascending'
  const collapse = groups.some((group) => !hidden.includes(group.id))
  const toggle = `${collapse ? 'Collapse' : 'Expand'} all groups in ${title}`
  const sections = groups.map(({ id, name, rows }) => {
    const open = !hidden.includes(id)
    return `<details data-icon-group="${esc(id)}" ${open ? 'open' : ''}>
      <summary>${icon('arrow', 15)}${badge(rows[0], name)}${esc(name)} <small>${rows.length}</small></summary>
      ${open ? `<div class="icon-grid">${rows.map((row) => card(row, visible.push(row) - 1, key)).join('')}</div>` : ''}
    </details>`
  })
  return `<section data-icon-section="${kind}">
    <div class="icon-section-controls">
      <h3><button data-icon-fold title="${toggle}" aria-label="${toggle}" aria-expanded="${collapse}">
        ${categoryIcon(kind, 17)}${title}<small>${count}</small>${icon('down', 15)}
      </button></h3>
      ${
        kind === 'item'
          ? `<div class="item-grouping" role="group" aria-label="Group items by">
        <button data-item-grouping="tier" aria-pressed="${section.itemGrouping === 'tier'}">Tier</button>
        <button data-item-grouping="class" aria-pressed="${section.itemGrouping === 'class'}">Class</button>
      </div>`
          : ''
      }
      <div class="icon-sort">
        ${choiceButton('Sort icons', 'data-icon-sort', options, key)}
        <button data-icon-direction aria-label="${action}" title="${action}">${ascending ? '↑' : '↓'}</button>
      </div>
    </div>
    ${sections.join('')}
  </section>`
}
