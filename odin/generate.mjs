// Lay out the input records once, at build time. Both binaries carry their
// own field offsets, so the browser never has to fetch a separate manifest.
import { cpSync, mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { duelSignature } from '../odin-duels.js'
import { terms } from '../odin-profile.js'
import { schema } from './schema.mjs'

const { fields, alias } = schema
const nameOf = (s) => s.replace(/[^a-zA-Z0-9]/g, '_')
function lookup(group, names) {
  return Object.fromEntries(names.map((s) => [s, `${group}_${nameOf(s)}`]))
}
const labels = lookup('field', schema.labels)
const flags = Object.fromEntries(
  Object.entries(schema.flags).map(([group, names]) => [group, lookup(group, names)]),
)
const ids = Object.fromEntries(schema.ids.map((name, i) => [name, i + 1]))
const offsets = {}
let length = 0
const code = ['package duels', '', 'Profile :: struct {']
function field(key, n) {
  if (Object.hasOwn(offsets, key)) throw new Error(`Duplicate field ${key}`)
  offsets[key] = length
  length += n
  code.push(`  ${alias[key] ?? key}: ${n > 1 ? `[${n}]` : ''}f64,`)
}
for (const [k, v] of Object.entries(fields)) field(k, v)
for (const group of [labels, ...Object.values(flags)]) for (const key of Object.values(group)) field(key, 1)
code.push('}', `#assert(size_of(Profile) == ${length * 8})`, '')
for (const [name, n] of Object.entries(ids)) code.push(`id_${nameOf(name)} :: ${n}`)
for (const [index, term] of terms.entries()) if (term) code.push(`term_${term} :: ${index}`)
export const layout = { signature: duelSignature, offsets, length, ids, flags, labels }

if (import.meta.main) {
  const target = 'reports/odin/src'
  mkdirSync(target, { recursive: true })
  // Don't let a deleted source survive an incremental build.
  const inputs = new Set(readdirSync('odin/duels'))
  for (const previous of readdirSync(target))
    if (previous.endsWith('.odin') && !inputs.has(previous) && previous !== 'profile.odin')
      unlinkSync(`${target}/${previous}`)
  cpSync('odin/duels', target, { recursive: true })
  code.push('', `LAYOUT :: ${JSON.stringify(JSON.stringify(layout))}`)
  writeFileSync(`${target}/profile.odin`, `${code.join('\n')}\n`)
}
