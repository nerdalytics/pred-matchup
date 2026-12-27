import { newMatch, player } from '../match.js'

// Murdock faces Akeron in Offlane and Bayle faces Boris in Jungle.
// Leave Bayle automatic to exercise the editor and simulation fallback.
export function laneMatch() {
  const m = newMatch()
  m.view = 'In game'
  m.role = 'Offlane'
  m.active = 1
  m.players = [
    'murdock',
    'bayle',
    'the-fey',
    'legion',
    'faith',
    'akeron',
    'boris',
    'countess',
    'eden',
    'adele',
  ].map(player)
  m.players[2].role = 'Midlane'
  m.players[5].role = 'Offlane'
  m.players[6].role = 'Jungle'
  m.fight.seconds = 5
  return m
}
