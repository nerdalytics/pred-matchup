import assert from 'node:assert/strict'
import { appendFileSync, copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { db } from '../qa/fight-fixture.js'
import { releaseKey } from '../scripts/publish-rankings.mjs'
import { rulesVersion } from '../scripts/tournament-version.mjs'
import { balanceKey } from '../tournament-store.js'

test('the published tournament and browser saves survive artwork, copy and citation edits', async () => {
  const display = structuredClone(db)
  display.heroes.get('kira').image = './portrait.webp'
  display.items.get('malady').hint = 'Updated item help'
  display.heroStats.kira.url = 'https://example.com'
  display.abilities.kira.basic.hint = 'A clearer explanation'
  display.augments.kira[0].text = 'Updated description'
  display.form = { fresh: true }
  assert.equal(await balanceKey(display), await balanceKey(db))
  assert.equal(await releaseKey(display), await releaseKey(db))
  for (const change of [
    (d) => d.heroStats.kira.base.health++,
    (d) => d.items.get('malady').cost++,
    (d) => d.heroes.get('kira').roles.unshift('Support'),
    (d) => (d.augments.kira[0].text = ''),
    (d) => (d.items.get('malady').name = 'A different tie breaker'),
    (d) => (d.combat.kira.newRule = 1),
  ]) {
    const next = structuredClone(display)
    change(next)
    assert.notEqual(await balanceKey(next), await balanceKey(db))
    assert.notEqual(await releaseKey(next), await releaseKey(db))
  }
})

test('changes to rendering and coverage leave the rules intact while new fight dependencies count', (t) => {
  const root = resolve(import.meta.dirname, '..')
  const dir = mkdtempSync(join(tmpdir(), 'pred-rules-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  for (const file of readdirSync(root).filter((name) => name.endsWith('.js')))
    copyFileSync(join(root, file), join(dir, file))
  const original = rulesVersion(root)
  for (const file of [
    'icons.js',
    'ui.js',
    'choices.js',
    'perk-images.js',
    'shop.js',
    'controls.js',
    'view.js',
    'blessing-catalog.js',
    'fight-scope.js',
    'item-coverage.js',
    'crest-coverage.js',
  ])
    appendFileSync(join(dir, file), '\n// Edited presentation')
  assert.equal(rulesVersion(dir), original)

  for (const file of ['fight.js', 'tournament-candidates.js', 'targets.js', 'objectives.js']) {
    appendFileSync(join(dir, file), '\nexport const newRule = 1')
    assert.notEqual(rulesVersion(dir), original)
    copyFileSync(join(root, file), join(dir, file))
  }
  appendFileSync(join(dir, 'fight.js'), `\nimport { bonus } from ${JSON.stringify('./ui.js')}`)
  const extended = rulesVersion(dir)
  writeFileSync(join(dir, 'ui.js'), 'export const bonus = 3')
  assert.notEqual(rulesVersion(dir), extended)
})
