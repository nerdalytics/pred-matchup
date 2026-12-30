import {choiceButton} from './choices.js'
import {owner} from './match.js'
import {buildContext} from './build-context.js'
import {combatMatch} from './lanes.js'
import {buildStats, maxLevel} from './stats.js'
import {format,stats} from './stats-view.js'
import {esc,art} from './ui.js'
import {progress,sources} from './loadout.js'

// Keep the actual opposing roster out of saved player data. Rebuild the
// comparison on every render and preview, including when a seat changes sides.
export function against(db,m,seat) {
  const member = owner(m,seat)
  if (!member?.hero) return member
  const {match, seat:index} = buildContext(db,m,seat)
  const role = index === 0 ? match.role : combatMatch(db,match).players[index].role
  const p = {...member,role}
  const side = seat !== 'trial' && seat >= 5 ? 0 : 5
  const opponents = []
  for (const other of m.players.slice(side,side+5)) {
    if (!other.hero) continue
    const player = p.peak ? {...other,level:maxLevel} : other
    const hero = db.heroes.get(player.hero)
    const {total,base} = buildStats(db,player)
    opponents.push({player,hero,total,base})
  }
  if (!opponents.length) return p
  opponents.sort((a,b)=>b.total.health-a.total.health)
  const target = p.opponent === 'manual' ? null :
    opponents.find(row=>row.hero.id===p.opponent) ?? opponents[0]
  return {...p,opponents,target,targetMax:target?.total.health ?? p.targetMax}
}

export function targetPanel(db,p) {
  if (!p.opponents) return ''
  const {opponents,peak,target} = p
  const best = key => opponents.reduce((a,b)=>(a.total[key]??0)>=(b.total[key]??0)?a:b)
  const highlights = ['health','physicalArmor','magicalArmor','mana','physicalPower','magicalPower']
  highlights.push(...Object.keys(stats).filter(key=>!highlights.includes(key)))
  const rows = highlights.map(key=>[key,best(key)]).filter(([key,b])=>b.total[key])
  const meta = target ? [
    ...sources(db,target.player).map(r=>r.name),
    ...[target.player.crest,...target.player.items].filter(Boolean).map(id=>db.items.get(id).name)
  ] : []
  return `<section class="opponents">
    <div class="row">
      <h3>Opposing heroes</h3>
      <label class="peak"><input type="checkbox" data-peak ${peak?'checked':''}>Compare at level 18</label>
    </div>
    <div class="target-line">
      ${target ? art(target.hero):''}
      <label>Ability target
        ${choiceButton('Ability target','data-opponent',{
          max:'Highest max HP',
          ...Object.fromEntries(opponents.map(o=>[o.hero.id,`${o.hero.name} · ${format('',o.total.health)} HP`])),
          manual:'Custom HP'
        },p.opponent)}
      </label>
      ${target?`<div><b>${esc(target.hero.name)} · Lv ${target.player.level}</b>
        <span class="reason"><strong data-target-max>${format('',target.total.health)} HP</strong> · ${format('',target.total.physicalArmor)} physical armor · ${format('',target.total.magicalArmor)} magical armor</span></div>`:''}
    </div>
    ${target?`<p class="reason">${esc(meta.join(' · '))}${progress(db,target.player)<4 ? `${meta.length?' · ':''}Incomplete draft choices` : ''}</p>`:''}
    <details class="rules"><summary>Highest opposing stats</summary>
      <p>Each maximum names its owner. Ability calculations use the selected hero’s own stats together. Unknown picks and unrecorded stacks add nothing.</p>
      <div class="maxima">${rows.map(([key,b])=>`<div>
        <span>${stats[key]}</span><b>${format(key,b.total[key])}</b><span>${esc(b.hero.name)}</span>
      </div>`).join('')}</div>
    </details>
  </section>`
}
