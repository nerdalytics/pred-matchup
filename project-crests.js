import { questCredit, questProgress } from './kills.js'
import { buildStats } from './stats.js'

// Repeat the existing quest rules for two stages, including a return to
// base. Use the actual path and counts if the player is still on the quest.
function unlock(db, p, saved, path, minute, timeline, record) {
  const { duration, factor, events, observed } = timeline
  const name = (id) => db.items.get(id).name
  const recorded = saved.crest && !saved.planned?.crest
  const equipped =
    (recorded && saved.crest === p.crest && path.finals.includes(saved.crest)) ||
    ['obeliskSouls', 'ortusTakedowns', 'saphirHealth'].some((key) => observed.has(key))
  const inQuest = [path.start, path.middle].includes(p.crest)
  const q = inQuest && questProgress(db, p)
  const counted = q && [...observed].some((key) => key.startsWith(p.crest))
  if (counted && q.value < q.goal) {
    record(p.crest, `${q.value}/${q.goal} ${q.resource} · ${name(p.crest)}`, 'recorded')
    return null
  }
  const kills = ['units', 'siege', 'leaders', 'kills'].reduce((sum, k) => sum + events(k), 0)
  const basics = path.start === 'marksman-crest'
  const stage = path.start
  const amount = questCredit(path, {
    kills,
    hits: Math.floor(duration * factor * (basics ? 8 : 4)),
    charges: Math.floor(duration * Math.min(2, 1.5 * factor)),
    restored: Math.floor(duration * factor * (stage === 'titan-crest' ? 50 : 36)),
  })
  const mixed =
    counted ||
    (observed.has('unitKills') &&
      ['marksman-crest', 'magician-crest', 'occult-crest', 'rogue-crest'].includes(stage))
  const stageTime = (path.amount * duration) / Math.max(1, amount)
  const mid = p.crest === path.middle
  const checkpoint = inQuest && minute > 0 ? minute : stageTime * (Number(mid) + Number(counted))
  const first = mid || counted ? checkpoint : checkpoint + stageTime
  const ready = mid && counted ? checkpoint : first + stageTime + 0.5
  if (!equipped && ready > duration) {
    const current = mid || first <= duration ? path.middle : path.start
    record(p.crest, `Still on ${name(current)}`, mixed ? 'mixed' : 'estimated')
    p.crest = current
    return null
  }
  const start = Math.min(ready, equipped && minute ? minute : duration)
  return { start, minutes: duration - start, mixed }
}

export function projectCrest(db, p, saved, minute, future, timeline, record) {
  const id = p.crest
  if (!id) return
  const path = db.crestPaths.find((row) => [row.start, row.middle, ...row.finals].includes(id))
  if (!path) return
  const final = path.finals.includes(id) ? id : future
  if (!path.finals.includes(final)) return
  const active = unlock(db, p, saved, path, minute, timeline, record)
  if (!active) return
  p.crest = final
  const { minutes, start, mixed } = active
  const { factor, events, observed } = timeline
  const c = p.conditions
  const when = `${id !== final ? `→ ${db.items.get(final).name} · ` : ''}from ${Number(start.toFixed(1))}m`
  function gain(key, value, label) {
    if (observed.has(key)) record(id, label(c[key]), 'recorded')
    else {
      c[key] = value
      record(
        id,
        `${when} · ${label(value)}`,
        mixed || (observed.has('takedowns') && final !== 'saphirs-mantle') ? 'mixed' : 'estimated',
      )
    }
  }
  if (final === 'obelisk') {
    // Five activations per minute is a hard ceiling, not five free stacks.
    const targets = ['units', 'siege', 'leaders', 'takedowns'].reduce((n, k) => n + events(k, minutes), 0)
    const souls = Math.min(targets, Math.floor(minutes * 5), Math.floor(minutes * 1.35 * factor))
    gain('obeliskSouls', souls, (n) => `${n} souls · +${n} magical power · +${6 * n} Condemn damage`)
  } else if (final === 'ortus') {
    const stacks = Math.floor(events('takedowns', minutes) * 0.45)
    gain('ortusTakedowns', stacks, (n) => `${n} stacks · +${3 * n} physical power`)
  } else if (final === 'saphirs-mantle') {
    // One target per successful activation. Use half the completed bonus
    // health as the average while the player is still accumulating gear.
    const { base, total } = buildStats(db, p)
    const bonus = Math.max(0, total.health - base.health)
    const uses = Math.floor(Math.max(0, minutes - 0.1) * Math.min(60 / 75, 0.25 * factor))
    gain('saphirHealth', Math.floor(uses * 0.2 * (60 + (0.0125 * bonus) / 2)), (n) => `+${n} permanent HP`)
  } else if (id !== final) record(id, when, mixed ? 'mixed' : 'estimated')
}
