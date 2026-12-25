import {stats} from './stats.js'
import {esc} from './ui.js'

const effects = {
  antiheal:'Anti-heal', antiShield:'Anti-shield', antiCrit:'Anti-crit', antiHealth:'Anti-health',
  antiAttack:'Anti-attack', physicalPen:'Physical penetration', magicPen:'Magic penetration',
  shred:'Armor shred', cleanse:'Cleanse', cc:'Crowd control', heal:'Healing', allyHeal:'Ally healing',
  onHit:'On hit', shield:'Shield', mobile:'Mobility', defense:'Defense', burst:'Burst',
  attacks:'Basic attacks', poke:'Poke', peel:'Peel', engage:'Engage', dive:'Dive', scaling:'Scaling'
}
const classes = ['Assassin','Enchanter','Fighter','Mage','Marksman','Tank']
const alphabetic = (a,b) => a.localeCompare(b,'en',{sensitivity:'base'})
const options = (values, chosen) => Object.entries(values).map(([id,label]) =>
  `<option value="${id}" ${chosen===id?'selected':''}>${esc(label)}</option>`).join('')
const order = {az:'Name A–Z',za:'Name Z–A',low:'Lowest cost',high:'Highest cost'}
const byName = (a,b) => alphabetic(a[1],b[1])

export function shopFilters(db, type, state = {}) {
  const suggested = type === 'suggested'
  const crest = type === 'crest'
  const noun = suggested ? 'suggestions' : crest ? 'crests' : 'items'
  const entries = [...db.items.values()].filter(item => (item.tier === 'crest') === crest)
  const keys = new Set(entries.flatMap(item=>Object.keys(db.itemStats[item.id] ?? {})))
  const bonuses = Object.entries(stats).filter(([stat])=>keys.has(stat)).sort(byName)
  const tags = Object.entries(effects).filter(([tag])=>entries.some(i=>i.tags.includes(tag))).sort(byName)
  const sorts = crest ? {az:order.az,za:order.za} : suggested ? {best:'Best match',...order} : order
  const select = (key,label,values) => `<select aria-label="${label} ${noun}" data-shop="${key}">${options(values,state[key])}</select>`
  return `<div class="shop-filters" data-shop-for="${type}">
    ${select('order','Sort',sorts)}
    <select aria-label="Filter ${noun} by stat or effect" data-shop="bonus">
      <option value="">All stats & effects</option>
      <optgroup label="Listed stat">${options(Object.fromEntries(bonuses),state.bonus)}</optgroup>
      <optgroup label="Effect">${options(Object.fromEntries(tags.map(([k,v])=>['tag-'+k,v])),state.bonus)}</optgroup>
    </select>
    ${suggested ? select('kind','Filter',{all:'All picks',Counter:'Counters',Synergy:'Synergies',Core:'Core'}) :
      select('build','Class for',{'':'All classes',...Object.fromEntries(classes.map(c=>[c.toLowerCase(),c]))})}
    <button class="link" data-clear-shop="${type}">Clear filters</button>
  </div>`
}

export function accepts(db,entry,{bonus,build}={}) {
  if (build && !entry.builds.includes(build)) return false
  if (!bonus) return true
  return bonus.startsWith('tag-') ? entry.tags.includes(bonus.slice(4)) :
    Object.hasOwn(db.itemStats[entry.id] ?? {},bonus)
}

export function compareItems(a,b,sort) {
  const name = alphabetic(a.name,b.name)
  if (sort === 'za') return -name
  if ((sort==='low' || sort==='high') && (a.cost==null || b.cost==null)) {
    return Number(a.cost==null) - Number(b.cost==null) || name
  }
  if (sort === 'low') return a.cost - b.cost || name
  if (sort === 'high') return b.cost - a.cost || name
  return name
}

export function sortedPicks(db, picks, state={}) {
  const filtered = picks.filter(({entry,kind}) => accepts(db,entry,state) &&
    (!state.kind || state.kind === 'all' || kind === state.kind))
  if (state.order && state.order !== 'best') filtered.sort((a,b)=>compareItems(a.entry,b.entry,state.order))
  return filtered
}

export function readShop(parent) {
  return Object.fromEntries([...parent.querySelectorAll('[data-shop]')].map(e=>[e.dataset.shop,e.value]))
}
