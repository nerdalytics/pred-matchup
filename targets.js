import {choiceButton} from './choices.js'
import {owner} from './match.js'
import {buildContext} from './build-context.js'
import {combatMatch} from './lanes.js'
import {buildStats, format, stats, maxLevel} from './stats.js'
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

// Permanent percent penetration on the item, before flat penetration.
// See data/targets.md for scope and exclusions.
const penetration = {
  magical:{caustica:35,'scalding-sceptre':18},
  physical:{demolisher:25,'the-perforator':30,'zealous-tomahawk':18}
}

export function armorEstimate(p,build,row) {
  if (!p.target || !['physical','magical','true'].includes(row.kind) ||
     row.factors?.length > 1 || (row.partial && row.start == null && !row.terms.length)) return null
  const armor=effectiveArmor(p,build,row.kind,row.slot,p.target.total)
  if (armor<0) return null
  return {armor,ratio:100/(100+armor)}
}

export function effectiveArmor(p,build,kind,slot,total) {
  if (kind==='true' || (p.hero==='murdock' && slot==='ultimate')) return 0
  const key = `${kind}Armor`
  let armor=total[key]
  for (const effect of build.effects) {
    if (effect.scope==='target' && effect.stat===key) armor *= effect.multiplier ?? 1
  }
  const c=p.conditions ?? {}
  if (p.eternal==='knell') armor *= 1-(.02+.002*p.level)*(c.rust??0)
  if (kind==='physical') {
    if (p.minors?.includes('breach') && c.breach) armor *= .65
    if (p.items.includes('citadel') && c.intimidation) armor *= .8
    if (p.items.some(id=>['basilisk','ruthless-broadsword','viper'].includes(id))) armor *= 1-.045*(c.corrode??0)
  } else if (p.items.includes('magnify')) armor *= 1-.06*(c.magnify??0)
  for (const id of p.items) armor *= 1 - (penetration[kind][id] ?? 0)/100
  armor -= (build.total[`${kind}Penetration`] ?? 0) + (build.total.hybridPenetration ?? 0)
  return armor
}
