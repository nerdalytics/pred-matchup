// Compile only numeric cooldown and cost fields with an explicit skill slot.
// The full change log is fetched on demand, separate from the calculator.
import {readFileSync, writeFileSync} from 'node:fs'

export function compile(history) {
  const heroes = {}
  for (const [id, records] of Object.entries(history.heroes)) {
    const skills = {}
    heroes[id] = skills
    for (const {slot, stat, after, version} of records) {
      if (!['primary','secondary','alternative','ultimate'].includes(slot)) continue
      const type = /^(cooldown|cd)$/i.test(stat) ? 'cooldown' : /^(mana )?cost$/i.test(stat) ? 'cost' : ''
      if (!type || !(after && /^[\d./s]+(?: mana)?$/i.test(after))) continue
      const values = after.replace(/s| mana/gi, '').split('/').map(Number)
      if (!values.every(Number.isFinite)) continue
      skills[slot] ??= {}
      skills[slot][type] ??= {values, version}
    }
  }
  return {patches:history.patches, heroes}
}

if (import.meta.main) {
  const data = file => new URL(`../data/${file}.json`, import.meta.url)
  const history = JSON.parse(readFileSync(data('patch-history'), 'utf8'))
  writeFileSync(data('timings'), `${JSON.stringify(compile(history), null, 2)}\n`)
}
