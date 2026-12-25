import {art,esc} from './ui.js'
import {choices,progress,controls} from './loadout.js'
import {icon} from './icons.js'

function field(label,key,list,id,active) {
  const title = active?.name ?? ''
  const modeled = active?.rules?.length || ['knell','nihil','breach','broken-wings'].includes(id) || active?.movement
  return `<div class="choice">
    <label><small>${label}</small>
      <select aria-label="${label}" data-choice="${key}" required ${!list.length?'disabled':''}>
        <option value="">${list.length?'Choose':'Choose Eternal first'}</option>
        ${list.map(entry=>`<option value="${esc(entry.id)}" ${entry.id===id?'selected':''}>${esc(entry.name)}</option>`).join('')}
      </select>
    </label>
    ${active ? `<p>${esc(active.text)} ${modeled?'':'<em>Descriptive only.</em>'} <a href="${esc(active.url)}" target="_blank" rel="noopener" aria-label="Source for ${esc(title)}">↗</a></p>` : ''}
  </div>`
}

export function loadout(db,p,seat,expanded=false) {
  if (!p.hero || !db.augments?.[p.hero]) return ''
  const {deity,minors,augment} = choices(db,p)
  const eternal=db.eternals.get(p.eternal)
  const n=progress(db,p)
  const summary=[eternal?.name,...minors.map(e=>e?.name),augment?.name].filter(Boolean).join(' · ')
  return `<details class="loadout" data-loadout="${seat}" ${expanded?'open':''}>
    <summary>
      ${eternal?art(eternal,'eternal'):icon('crystal',22)}
      <span><strong>${esc(db.heroes.get(p.hero).name)} · Loadout</strong>
        <span class="reason">${esc(summary || 'Choose an Eternal, two blessings and an augment')}</span>
      </span>
      <span class="progress ${n===4?'gain':''}">${n===4?'Ready':`${n}/4`}</span>${icon('down',16)}
    </summary>
    <div class="choice-grid">
      ${field('Eternal','eternal',[...db.eternals.values()],p.eternal,deity && {...deity,name:eternal.name})}
      ${field('Minor blessing 1','first',deity?.minor[0] ?? [],p.minors[0],minors[0])}
      ${field('Minor blessing 2','second',deity?.minor[1] ?? [],p.minors[1],minors[1])}
      ${field('Hero augment','augment',db.augments[p.hero],p.augment,augment && {...augment,
        movement:db.mobility?.[p.hero]?.some(r=>r.augment===p.augment) || db.movement?.effects?.some(e=>e.when==='augment' && e.id===p.augment)})}
    </div>
    ${n<4?'<p class="reason incomplete">Incomplete · Leave unknown choices blank. Only selected effects count.</p>':''}
  </details>`
}

export function conditions(db,p) {
  const fields = controls(db,p)
  return `<details class="rules conditions"><summary>Stacks & active effects</summary>
    <p>Enter observed counts and toggle active effects. Use Other bonus HP for extra health the calculator hasn’t counted.</p>
    <div class="scenario">
      ${fields.map(({name,id,max,toggle,initial=0})=>{
        const value = p.conditions[id] ?? initial
        const props = toggle ? `type="checkbox" ${value?'checked':''}` :
          `type="number" inputmode="numeric" min="0" max="${max}" step="1" value="${value}"`
        return `<label>${esc(name)}<input ${props} data-condition="${esc(id)}"></label>`
      }).join('')}
    </div>
  </details>`
}
