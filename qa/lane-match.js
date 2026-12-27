import { newMatch, player } from '../match.js'

// Only three roles were recorded. The scoreboard fills the rest from the heroes.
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
  m.players[5].role = 'Jungle'
  m.fight.seconds = 5
  return m
}
