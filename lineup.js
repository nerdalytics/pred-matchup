import { allied, canDelay, normalizeGroup, seats } from './lineup-rules.js'

export { allied, canDelay, normalizeGroup, seats }
export const styles = { auto: 'By role', pressure: 'Pressure', protect: 'Protect' }

export function changeGroup(match, pair, key, value) {
  const f = match.fight
  if (key === 'preset' && value === 'auto') {
    delete f.group
    f.ally = -1
    f.enemy = -1
    return true
  }
  const group = f.group ?? normalizeGroup({ seats: pair })
  const { edit, plans } = group
  const plan = { ...plans[edit] }
  const i = Number(value)
  switch (key) {
    case 'preset': {
      if (value !== 'all' && value !== 'known') return false
      group.seats = seats.filter((n) => value === 'all' || match.players[n].hero)
      for (const side of [0, 5])
        if (!group.seats.some((n) => allied(n, side))) group.seats.push(pair[side ? 1 : 0])
      break
    }
    case 'toggle':
      if (!seats.includes(i)) return false
      if (group.seats.includes(i)) {
        if (!group.seats.some((j) => allied(i, j) && i !== j)) return false
        group.seats = group.seats.filter((j) => j !== i)
      } else {
        group.edit = i
        group.seats.push(i)
      }
      break
    case 'edit':
      if (!group.seats.includes(i)) return false
      group.edit = i
      break
    case 'at':
      if (!Number.isInteger(i) || i < 0 || i > 59 || (i && !canDelay(group, edit))) return false
      plan.at = i
      break
    case 'style':
      if (!Object.hasOwn(styles, value)) return false
      plan.style = value
      break
    case 'target':
    case 'aid':
      if (value !== 'auto' && (!group.seats.includes(i) || i === edit || allied(i, edit) !== (key === 'aid')))
        return false
      plan[key] = value === 'auto' ? undefined : i
      break
    default:
      return false
  }
  group.plans[edit] = plan
  f.group = normalizeGroup(group)
  return true
}

// A completed drag is a single edit. Invalid drops must never change the
// lineup, steal the current selection, or convert an automatic duel.
export function assignLink(match, pair, from, to, canAid) {
  if (!seats.includes(from) || !seats.includes(to) || from === to) return
  const key = allied(from, to) ? 'aid' : 'target'
  if (key === 'aid' && !canAid) return
  const group = match.fight.group ?? normalizeGroup({ seats: pair })
  const add = [from, to].filter((i) => !group.seats.includes(i))
  if (add.some((i) => !match.players[i].hero)) return
  const clear = !add.length && group.plans[from]?.[key] === to
  group.seats.push(...add)
  group.edit = from
  match.fight.group = group
  changeGroup(match, pair, key, clear ? 'auto' : to)
  return { key, clear }
}
