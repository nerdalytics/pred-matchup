import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { catalog, player } from '../match.js'
import { assembly } from '../recipes.js'
import { compareSkills } from '../scaling.js'
import { preview } from '../stats.js'

const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url)))
const items = data('items')
const db = {
  ...catalog([], items, [], {}, data('hero-stats'), data('item-stats')),
  recipes: data('recipes'),
  scaling: data('scaling'),
  modifiers: data('modifiers'),
  timings: data('timings'),
}

test('1.19.1 shop previews reflect the published stat changes, haste and upgrade cost', () => {
  const evidence = data('evidence')
  const patches = data('archive').map(({ url }) => url.split('/').at(-1))
  const slug = 'Patch_Notes_1.19.1'
  assert.ok(patches.includes(slug))
  const newer = patches
    .slice(0, patches.indexOf(slug))
    .flatMap((key) => evidence[key].rows)
    .filter(([, group, , , , , to]) => group === 'Equipment' && to)
  // Prisma and Echostep are triggered effects, not permanent item stats.
  const changes = evidence[slug].rows.filter(
    ([, group, , stat]) => group === 'Equipment' && !/^(Prisma|Echostep) /.test(stat),
  )
  assert.equal(changes.length, 14)
  for (const [, , name, stat, , , after] of changes) {
    // A later change supersedes only this item's affected stat.
    if (newer.some(([, , item, field]) => item === name && field === stat)) continue
    const { id } = items.find((item) => item.name === name)
    const p = player('murdock')
    const value = Number.parseFloat(after)
    if (stat === 'Cost') {
      p.items[0] = db.recipes[id].parts[0]
      assert.equal(assembly(db, p, id).remaining, value - db.items.get(p.items[0]).cost, name)
      continue
    }
    const key = stat[0].toLowerCase() + stat.slice(1).replaceAll(' ', '')
    const delta = preview(db, p, 0, id).find((row) => row.key === key)
    assert.ok(delta, `${name} · ${stat}`)
    assert.equal(delta.to - delta.from, value, name)
    if (key !== 'abilityHaste') continue
    const primary = compareSkills(db, p, 0, id).find(
      (row) => row.slot === 'primary' && row.kind === 'cooldown',
    )
    assert.equal(primary.to, (primary.from * 100) / (100 + value), name)
  }
})
