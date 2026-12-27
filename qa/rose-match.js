import { newMatch, player } from '../match.js'

export function roseMatch() {
  const match = newMatch()
  match.view = 'In game'
  match.role = 'Offlane'
  match.active = 9
  match.fight.seconds = 60
  match.fight.expanded = true
  const heroes = [
    'murdock',
    'feng-mao',
    'gideon',
    'kira',
    'muriel',
    'akeron',
    'bayle',
    'countess',
    'eden',
    'adele',
  ]
  const roles = [
    '',
    'Jungle',
    'Midlane',
    'Support',
    'Carry',
    'Offlane',
    'Jungle',
    'Midlane',
    'Carry',
    'Support',
  ]
  match.players = heroes.map((id, i) => ({ ...player(id), role: roles[i] }))
  match.fight.group = { seats: heroes.map((_, i) => i), plans: {}, edit: 9 }
  Object.assign(match.players[9], {
    eternal: 'krix',
    minors: ['bulk', 'thick-hide'],
    augment: 'court-of-roses',
  })
  return match
}
