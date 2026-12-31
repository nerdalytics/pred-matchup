import { goalLabels as itemLabels } from './item-goals.js'
import { profileNames } from './tournament-profiles.js'

export const goalLabels = {
  overall: 'Overall',
  opponent: 'Counter',
  'anti-tank': 'Anti-tank',
  burst: 'Burst',
  sustain: 'Sustain',
  support: 'Support',
  tank: 'Tank 1v1',
  'tank-mixed': 'Tank 2v2',
  comeback: 'Comeback',
  scaling: 'Scaling',
}

// Existing files can contain several profile names for the same build.
const profiles = new Map(
  Object.entries(profileNames).map(([id, name]) => [name, id === 'fit' ? 'Hero fit' : itemLabels[id]]),
)

export function buildLabel(name) {
  return name
    .split(' · ')
    .filter((part) => part !== 'Purchase timing')
    .map((part) => profiles.get(part) ?? part)
    .join(' · ')
}
