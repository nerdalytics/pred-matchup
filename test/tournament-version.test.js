import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { hash } from 'node:crypto'
import { appendFileSync, copyFileSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { db } from '../qa/fight-fixture.js'
import { releaseKey } from '../scripts/publish-rankings.mjs'
import { ruleModules, rulesVersion } from '../scripts/tournament-version.mjs'
import { buildPool } from '../tournament-pool.js'
import { balanceKey } from '../tournament-store.js'
import { simulationVersion } from '../tournament-version.js'

const root = resolve(import.meta.dirname, '..')

test('the published tournament and browser saves survive artwork, copy and citation edits', async () => {
  const display = structuredClone(db)
  display.heroes.get('kira').image = './portrait.webp'
  display.items.get('malady').hint = 'Updated item help'
  display.heroStats.kira.url = 'https://example.com'
  display.abilities.kira.basic.hint = 'A clearer explanation'
  display.abilities.kira.alternative.name = ''
  display.augments.kira[0].text = ''
  display.augments.kira[0].stackLabel = 'Translated stacks'
  display.items.get('malady').name = 'Translated item'
  display.heroes.get('kira').name = 'Translated hero'
  display.blessings.stacks.unitKills = 'Last hits'
  display.crestPaths[0].quest = 'Updated help'
  display.strategy.requirements[0].trigger = 'Help an ally'
  display.strategy.starters.Carry.reverse()
  display.timings.patches = {}
  display.movement.common = []
  display.mobility = {}
  display.bat = {}
  display.form = { fresh: true }
  assert.equal(await balanceKey(display), await balanceKey(db))
  assert.equal(await releaseKey(display), await releaseKey(db))
  for (const change of [
    (d) => d.heroStats.kira.base.health++,
    (d) => d.items.get('malady').cost++,
    (d) => d.heroes.get('kira').roles.unshift('Support'),
    (d) => (d.augments.kira[0].rules = []),
    (d) => d.heroStats.kira.base.basicAttackTime++,
    (d) => d.movement.heroes.kira[0].value++,
    (d) => d.timings.heroes.kira.primary.cooldown.values[0]++,
    (d) => d.strategy.requirements[0].heroes.pop(),
    (d) => d.crestPaths[0].finals.pop(),
    (d) => d.blessings.eternals.aion.minor[0].pop(),
    (d) => (d.scaling.kira.basic[0].label = 'Changed formula identifier'),
    (d) => (d.combat.kira.primary.trigger = 'hit'),
    (d) => (d.combat.kira.newRule = 1),
  ]) {
    const next = structuredClone(display)
    change(next)
    assert.notEqual(await balanceKey(next), await balanceKey(db))
    assert.notEqual(await releaseKey(next), await releaseKey(db))
  }
})

test('renaming items and removing descriptions cannot affect generated builds', () => {
  const display = structuredClone(db)
  for (const item of display.items.values()) item.name = 'Same name'
  for (const rows of Object.values(display.augments)) for (const row of rows) row.text = ''
  display.abilities = {}
  const ids = ['murdock', 'lt-belica', 'muriel']
  assert.deepEqual([...buildPool(display, 'fit', ids)], [...buildPool(db, 'fit', ids)])
})

test('the fingerprint covers the complete Node import graph and rules never render the UI', () => {
  // Load both entry points in a fresh process. Cached test imports could hide
  // a new dependency or a re-export missed by the dependency scanner.
  const actual = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import { registerHooks } from 'node:module'
    import { relative } from 'node:path'
    import { fileURLToPath } from 'node:url'
    const files = []
    registerHooks({ load(url, context, next) {
      if (url.startsWith('file:')) files.push(relative(process.cwd(), fileURLToPath(url)))
      return next(url, context)
    } })
    for (const entry of process.argv.slice(1)) await import(entry)
    console.log(JSON.stringify(files.sort()))
  `,
      './tournament-run.js',
      './tournament-pool.js',
      './endgame.js',
      './tournament-evaluator.js',
    ],
    { cwd: root, encoding: 'utf8' },
  )
  const modules = ruleModules(root)
  assert.deepEqual([...modules.keys()].sort(), JSON.parse(actual))
  for (const [file, code] of modules) {
    assert.doesNotMatch(file, /-view\.js$/)
    assert.doesNotMatch(
      code,
      /<(?:button|section|span|div|details|label|input|summary|option|p|select)\b|\b(?:document|window)\.\w/,
      file,
    )
  }
})

test('rendering edits preserve browser and release keys while new fight dependencies count', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pred-rules-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const files = readdirSync(root).filter((name) => name.endsWith('.js'))
  for (const file of files) copyFileSync(join(root, file), join(dir, file))
  const original = rulesVersion(root)
  assert.equal(original, simulationVersion, 'The browser and Actions must use the same rules identity.')
  for (const file of [
    ...files.filter((file) => file.endsWith('-view.js')),
    'app.js',
    'match.js',
    'lineup.js',
    'lane-edit.js',
    'advice.js',
    'item-reasons.js',
    'item-goals.js',
    'build-plan.js',
    'build-synergies.js',
    'build-combinations.js',
    'build-progression.js',
    'progression-text.js',
    'stacking.js',
    'ranking-labels.js',
    'leveling-sources.js',
    'ranked-form.js',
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
  ]) {
    assert.ok(files.includes(file), file)
    appendFileSync(join(dir, file), '\nexport const caption = "New caption"')
  }
  const edited = rulesVersion(dir)
  assert.equal(edited, original)
  assert.equal(await releaseKey(db, edited), await releaseKey(db))
  assert.equal(await balanceKey(db, edited), await balanceKey(db, original))

  for (const file of [
    'fight.js',
    'fight-blessings.js',
    'item-events.js',
    'combat-effects.js',
    'endgame.js',
    'endgame-candidates.js',
    'endgame-scores.js',
    'tournament-candidates.js',
    'targets.js',
    'objectives.js',
    'match-rules.js',
    'lineup-rules.js',
    'progression-rules.js',
    'build-selection.js',
    'item-priority.js',
    'goal-score.js',
    'synergy-rules.js',
    'skill-order.js',
    'leveling-charts.js',
    'stats.js',
    'loadout.js',
    'kills.js',
  ]) {
    appendFileSync(join(dir, file), '\nexport const newRule = 1')
    // Compatibility is specific to the replayed graph. Edits to optimized
    // modules, just like edits to any other rule, get the full new digest.
    const current = rulesVersion(dir)
    assert.notEqual(current, original)
    assert.equal(current, hash('sha256', JSON.stringify([...ruleModules(dir)])))
    copyFileSync(join(root, file), join(dir, file))
  }
  appendFileSync(join(dir, 'fight.js'), `\nimport { bonus } from ${JSON.stringify('./ui.js')}`)
  const extended = rulesVersion(dir)
  writeFileSync(join(dir, 'ui.js'), 'export const bonus = 3')
  assert.notEqual(rulesVersion(dir), extended)
})
