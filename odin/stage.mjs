import { hash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const site = process.argv[2]
const wasm = readFileSync('reports/odin/duels.wasm')
const file = `duels-${hash('sha256', wasm)}.wasm`
writeFileSync(join(site, 'assets', file), wasm)
writeFileSync(join(site, 'odin-asset.js'), `export const odinAsset = './assets/${file}'\n`)
console.log(file, wasm.length, 'bytes,', gzipSync(wasm).length, 'bytes with gzip')
