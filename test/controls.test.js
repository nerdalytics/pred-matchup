import assert from 'node:assert/strict'
import test from 'node:test'
import { abilityChanges, gearEffects } from '../ability-view.js'
import { controlsSheet, keycap } from '../controls.js'
import { records } from '../history.js'
import { newMatch, player, restore } from '../match.js'
import { db } from '../qa/fight-fixture.js'
import { decodeMatch, encodeMatch } from '../share.js'
import { render } from '../view.js'

test('default bindings follow the slot across every hero, including multi-form kits', () => {
  for (const id of db.heroes.keys()) {
    const p = player(id)
    for (const [layout, expected] of Object.entries({
      ps: ['L1', 'L2', 'R1', 'L1 + R1', 'R2'],
      xbox: ['LB', 'LT', 'RB', 'LB + RB', 'RT'],
      pc: ['Q', 'E', 'RMB', 'R', 'LMB'],
    })) {
      const sheet = controlsSheet(db, p, layout)
      const slots = ['primary', 'secondary', 'alternative', 'ultimate', 'basic', 'passive']
      for (const [i, slot] of slots.entries()) {
        const row = sheet.split(`data-control-row="${slot}">`)[1].split('</li>')[0]
        const name = db.abilities[id][slot].name.replaceAll('&', '&amp;')
        assert.ok(row.includes(`<strong>${name}</strong>`), `${id} ${slot} ${name}`)
        if (slot === 'passive') assert.doesNotMatch(row, /<kbd/)
        else assert.ok(row.includes(`<kbd data-binding="${slot}">${expected[i]}</kbd>`), `${id} ${slot}`)
      }
    }
  }
})

test('Blink uses the same input for Phase and Tele-Blink', () => {
  const phase = controlsSheet(db, player('phase'), 'ps')
  assert.match(phase, /Essence Catalyst.*data-binding="blink"><svg/)
  for (const name of ['Triangle', 'Square', 'Circle', 'Cross']) {
    assert.ok(phase.includes(`role="img" aria-label="${name}"`))
    assert.ok(!phase.includes(`>${name}<`))
  }
  const p = player('murdock')
  p.items[0] = 'warp-stream'
  assert.match(controlsSheet(db, p, 'pc'), /Tele-Blink.*data-binding="blink">4/)
})

test('layout is shared, validated and independent of the hero, ranks and gear', async () => {
  const m = newMatch()
  const p = m.trial
  p.ranks.alternative = 3
  p.items[0] = 'alternator'
  m.view = 'Heroes'
  assert.equal(m.layout, 'ps')
  const old = structuredClone(m)
  delete old.layout
  assert.deepEqual(restore(db, old), m)
  for (const layout of ['unknown', '__proto__', ['pc'], null]) {
    assert.equal(restore(db, { ...m, layout }).layout, 'ps')
  }
  m.layout = 'xbox'
  const other = await decodeMatch(db, await encodeMatch(m))
  assert.deepEqual(other, m)
  const html = render(db, other)
  assert.ok(html.includes(`<small>Alternate</small>${keycap('alternative', 'xbox')}`))
  assert.ok(html.includes(keycap('blink', 'xbox')))
  assert.doesNotMatch(html, /data-binding="alternative">R1/)
})

test('the same control appears in draft effects, item descriptions and ability comparisons', () => {
  const m = newMatch()
  m.layout = 'pc'
  m.players[0] = player('greystone')
  const p = m.players[0]
  p.eternal = 'vermis'
  p.minors[0] = 'mechadrive'
  assert.ok(render(db, m).includes(`secondary cooldown ${keycap('secondary', 'pc')}`))
  assert.ok(
    gearEffects(db, ['alternator'], 'Effects', 'pc').includes(
      `alternate ability ${keycap('alternative', 'pc')}`,
    ),
  )
  const changes = abilityChanges(db, p, 0, 'demon-edge', undefined, [], 'pc')
  assert.ok(changes.includes(`${keycap('alternative', 'pc')}Assault The Gates`))
  assert.ok(changes.includes(`${keycap('primary', 'pc')}Make Way`))
})

test('patch history accepts both Alternate and the previous Alternative label', () => {
  const data = {
    heroes: { greystone: [{ version: '1', slot: 'alternative', stat: 'Damage', after: 123 }] },
    patches: { 1: { url: 'https://example.com' } },
  }
  for (const term of ['alternate', 'alternative']) {
    assert.match(records(data, 'greystone', 'all', term), /Alternate · Damage/)
  }
})
