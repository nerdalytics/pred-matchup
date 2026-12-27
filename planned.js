// The value must still match the suggestion. A replacement becomes a real
// selection immediately, even when it came through an older bookmark.
export const draftKeys = ['eternal', 'first', 'second', 'augment']
export const itemKeys = ['0', '1', '2', '3', '4', '5']
export const buildKeys = [...draftKeys, 'crest', ...itemKeys]

export function pickValue(p, key) {
  if (key === 'first' || key === 'second') return p.minors[key === 'first' ? 0 : 1]
  return itemKeys.includes(key) ? p.items[key] : p[key]
}

export function syncPlanned(p, source = p.planned) {
  if (!source) return
  const keep = {}
  for (const key of buildKeys) {
    if (source[key] && source[key] === pickValue(p, key)) keep[key] = source[key]
  }
  // Recording a minor also confirms its parent. A replan must never wipe it.
  if ((p.minors[0] && !keep.first) || (p.minors[1] && !keep.second)) delete keep.eternal
  if (Object.keys(keep).length) p.planned = keep
  else delete p.planned
}
