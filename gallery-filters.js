import { icon } from './icons.js'
import { itemClasses } from './item-classes.js'
import { damageScales, damageTriggers, damageTypes } from './item-damage.js'
import { searchText } from './match.js'
import { stats } from './stats-view.js'
import { esc } from './ui.js'

function categoryMatches(row, key) {
  return (
    key === 'all' ||
    row.kind === key ||
    row.counter?.type === key ||
    (row.note && (key === 'stacks' || (key === 'growth' && row.kind === 'item' && !row.utility)))
  )
}

function matches(row, filter) {
  const [field, key] = filter.split(':')
  switch (field) {
    case 'kind':
    case 'counter':
      return categoryMatches(row, key)
    case 'class':
      return row.itemClass === key
    case 'tier':
      return row.kind === 'item' && row.group === key
    case 'stat':
      return row.stats?.some(([stat, value]) => stat === key && value > 0)
    case 'damage':
      return row.damage?.some((effect) => effect.type === key)
    case 'trigger':
      return row.damage?.some((effect) => effect.triggers.includes(key))
    case 'scale':
      return row.damage?.some((effect) => effect.scales.includes(key))
  }
}

// The category and search box always narrow the results. Within the filter
// sheet, AND and OR combine properties of the same icon, including multi-hit gear.
export function findIcons(rows, kind, query, { selectedFilters = [], mode = 'and' } = {}) {
  const terms = query
    .replace(/\btier\s+([123])\b/gi, 'tier$1')
    .split(/\s+OR\s+/)
    .map((group) =>
      group
        .split(/\s+/)
        .filter((term) => term !== 'AND')
        .map(searchText)
        .filter(Boolean),
    )
    .filter((group) => group.length)
  return rows.filter(
    (row) =>
      categoryMatches(row, kind) &&
      (!terms.length || terms.some((group) => group.every((term) => row.search.includes(term)))) &&
      (!selectedFilters.length ||
        selectedFilters[mode === 'or' ? 'some' : 'every']((key) => matches(row, key))),
  )
}

export function filterGroups(catalog, categories) {
  const keys = new Set(catalog.flatMap((row) => row.stats?.map(([key]) => key) ?? []))
  return {
    stat: ['Gear stats', Object.fromEntries(Object.entries(stats).filter(([key]) => keys.has(key)))],
    damage: ['Item effects', damageTypes],
    trigger: ['Triggered by', damageTriggers],
    scale: ['Damage scales with', damageScales],
    counter: [
      'Counters',
      { stacks: 'Stacking', growth: 'Stacking items', charges: 'Charges', combat: 'Combat counters' },
    ],
    class: ['Item class', Object.fromEntries(itemClasses.map((name) => [name, name]))],
    tier: ['Item tier', { 'Tier 3': 'Tier 3', 'Tier 2': 'Tier 2', 'Tier 1': 'Tier 1', Evolved: 'Evolved' }],
    kind: ['Icon types', categories],
  }
}

function caption(groups, value) {
  const [field, key] = value.split(':')
  return (field === 'scale' ? 'Scales with ' : '') + groups[field][1][key]
}

export function activeFilters(groups, { selectedFilters, mode }) {
  if (!selectedFilters.length) return ''
  const chips = selectedFilters.map((value) => {
    const title = esc(caption(groups, value))
    return `<button type="button" data-remove-filter="${esc(value)}" aria-label="Remove ${title}">${title}${icon('close', 14)}</button>`
  })
  return `<button type="button" class="link" data-clear-filters>Clear</button>
    ${chips.join(`<small>${mode.toUpperCase()}</small>`)}`
}

function option(key, name, checked, radio = false) {
  return `<label><input type="${radio ? 'radio' : 'checkbox'}" name="${radio ? 'mode' : 'property'}"
    value="${esc(key)}" ${checked ? 'checked' : ''}><span>${esc(name)}${icon('check', 15)}</span></label>`
}

export function openIconFilters(root, groups, catalog, scope, state, apply) {
  const { selectedFilters, mode, kind, query } = state
  const dialog = document.createElement('dialog')
  dialog.className = 'icon-filters'
  dialog.setAttribute('aria-label', 'Filter icons')
  dialog.setAttribute('closedby', 'any')
  const sections = Object.entries(groups)
    .filter(([key]) => key !== 'kind' || kind === 'all')
    .map(([key, [title, options]]) => {
      const buttons = Object.entries(options).map(([id, name]) => {
        const value = `${key}:${id}`
        return option(value, name, selectedFilters.includes(value))
      })
      return `<fieldset><legend>${title}</legend><div>${buttons.join('')}</div></fieldset>`
    })
  dialog.innerHTML = `
    <div class="row dialog-head"><h2>Filter icons</h2>
      <button type="button" aria-label="Cancel filters" data-cancel>${icon('close', 19)}</button></div>
    <div class="filter-mode" role="radiogroup" aria-label="Combine filters">
      ${option('and', 'All · AND', mode === 'and', true)}
      ${option('or', 'Any · OR', mode === 'or', true)}
    </div>
    <div class="filter-choices">
      ${kind === 'all' ? '' : `<p>Within ${esc(scope)}</p>`}
      ${sections.join('')}
    </div>
    <div class="filter-actions"><button type="button" class="link" data-clear>Clear filters</button>
      <button type="button" class="primary" data-apply aria-live="polite"></button></div>`
  const properties = [...dialog.querySelectorAll('[name=property]')]
  const confirm = dialog.querySelector('[data-apply]')
  const draft = () => ({
    mode: dialog.querySelector('[name=mode]:checked').value,
    selectedFilters: properties.filter((input) => input.checked).map((input) => input.value),
  })
  const count = () => {
    const size = findIcons(catalog, kind, query, draft()).length
    confirm.textContent = `Show ${size} ${size === 1 ? 'icon' : 'icons'}`
  }
  dialog.onchange = count
  dialog.querySelector('[data-clear]').onclick = () => {
    for (const input of properties) input.checked = false
    count()
  }
  dialog.querySelector('[data-cancel]').onclick = () => dialog.close()
  confirm.onclick = () => {
    dialog.close()
    apply(draft())
  }
  dialog.onclose = () => dialog.remove()
  root.append(dialog)
  count()
  dialog.showModal()
}
