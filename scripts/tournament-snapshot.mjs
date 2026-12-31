// The snapshot describes already published files. Its format can change
// independently of the simulator, current hero catalogue and UI revision.
import { execFileSync } from 'node:child_process'
import { hash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync, gzipSync } from 'node:zlib'

import { checkEndgame, endgameIndex, standingsLimit } from '../published-endgame.js'
import { blockLimit, extensionDepths, sharedBlocks, sharedRounds } from '../tournament-depths.js'

export const snapshotVersion = 1
const MiB = 1024 * 1024
const limit = 96 * MiB
const sha = (bytes) => hash('sha256', bytes)
const hex = (key) => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key)

function check(valid) {
  if (!valid) throw new Error('Invalid tournament snapshot.')
}

function read(path, max) {
  const stat = lstatSync(path)
  check(stat.isFile() && stat.size > 0 && stat.size <= max)
  return readFileSync(path)
}

// Only names derived from the validated indexes can reach the filesystem.
// Reject existing links even in the middle of a destination path.
function asset(site, name) {
  let path = site
  for (const part of ['data', ...name.split('/')]) {
    const dir = lstatSync(path, { throwIfNoEntry: false })
    check(!dir || dir.isDirectory())
    path = join(path, part)
  }
  const stat = lstatSync(path, { throwIfNoEntry: false })
  check(!stat || (stat.isFile() && stat.nlink === 1))
  return path
}

// Compare ZIP members, not compressor versions. Read only the sizes of
// already verified shards and never extract anything to the filesystem.
function checkZip(root, names, files) {
  const expected = Object.fromEntries(
    names.map((name) => {
      const bytes = files.get(root + name)
      return [name, [bytes.length, sha(bytes)]]
    }),
  )
  const verify = `
import hashlib, io, json, stat, sys, zipfile
expected = json.loads(sys.stdin.buffer.readline())
with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as archive:
    if len(archive.infolist()) != len(expected):
        sys.exit(1)
    for entry in archive.infolist():
        size, digest = expected.pop(entry.orig_filename)
        if entry.file_size != size or stat.S_IFMT(entry.external_attr >> 16) not in (0, stat.S_IFREG):
            sys.exit(1)
        if entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
            sys.exit(1)
        with archive.open(entry) as stream:
            data = stream.read(size + 1)
        if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
            sys.exit(1)
`
  try {
    execFileSync('python3', ['-I', '-c', verify], {
      input: Buffer.concat([Buffer.from(`${JSON.stringify(expected)}\n`), files.get(`${root}rankings.zip`)]),
      stdio: 'pipe',
    })
  } catch (error) {
    throw new Error('Invalid tournament rankings ZIP.', { cause: error })
  }
}

function collect(load) {
  const files = new Map()
  let remaining = limit
  function take(name, max, digest) {
    check(!files.has(name))
    const bytes = load(name, Math.min(remaining, max))
    check(bytes.length && bytes.length <= max && bytes.length <= remaining)
    if (digest !== undefined) check(hex(digest) && sha(bytes) === digest)
    remaining -= bytes.length
    files.set(name, bytes)
    return bytes
  }

  const { revision, ...rankings } = JSON.parse(take('rankings.json', 128 * 1024))
  const { balance, settings } = rankings
  check(rankings.version === 1 && hex(balance) && sha(JSON.stringify(rankings)) === revision)
  check(
    settings?.hero === 'all' &&
      settings.role === 'auto' &&
      settings.goal === 'all' &&
      settings.opponent === '' &&
      Number.isInteger(settings.generations) &&
      Number.isInteger(settings.seconds),
  )
  const root = `tournaments/${revision}/`
  const names = Object.keys(rankings.files)
  check(names.length <= 512 && names.includes('rankings/overall.json'))
  for (const name of names) {
    const match = /^(rankings|counter)\/([a-z0-9][a-z0-9-]{0,95})\.json$/.exec(name)
    check(match)
    const [, folder, id] = match
    const part = JSON.parse(take(root + name, 4 * MiB, rankings.files[name]))
    const counter = folder === 'counter'
    check(
      part.version === 2 &&
        part.balance === balance &&
        part.mode === 'evolution' &&
        part.complete === true &&
        isDeepStrictEqual(part.settings, {
          ...settings,
          goal: counter ? 'opponent' : id,
          opponent: counter ? id : '',
        }),
    )
  }
  take(`${root}rankings.zip`, limit)

  const rounds = JSON.parse(take('tournament-results.json', 4096))
  if (endgameIndex(rounds)) {
    check(rounds.balance === balance)
    const digest = rounds.files.all
    const bytes = take(`rounds/${digest}.bin`, standingsLimit, digest)
    checkEndgame(rounds, JSON.parse(gunzipSync(bytes, { maxOutputLength: 2 * standingsLimit })))
    const history = JSON.parse(take('tournament-history.json', 2 * MiB))
    check(
      history.version === 1 &&
        history.balance === balance &&
        history.seconds === rounds.seconds &&
        history.recoverySeconds === rounds.recoverySeconds &&
        history.generation === rounds.generation &&
        history.generations === settings.generations,
    )
    checkZip(root, names, files)
    return { files, info: { balance, generation: rounds.generation } }
  }
  const { extensions = [], through: evolved = rounds.rounds } = rounds
  const through = rounds.continuation?.through ?? evolved
  const modes = ['all', 'profiles', 'fit']
  check(
    rounds.version === 3 &&
      rounds.balance === balance &&
      rounds.rounds === sharedRounds &&
      Number.isInteger(rounds.seconds) &&
      Object.keys(rounds.files).length === modes.length &&
      Array.isArray(extensions) &&
      evolved === (extensions.length ? extensionDepths[extensions.length - 1] : sharedRounds),
  )
  function block(digest, depth, mode, parent) {
    check(hex(digest))
    const bytes = take(`rounds/${digest}.bin`, blockLimit(depth), digest)
    const file = JSON.parse(gunzipSync(bytes, { maxOutputLength: 2 * blockLimit(depth) }))
    check(
      file.version === 1 &&
        file.balance === balance &&
        file.seconds === rounds.seconds &&
        file.rounds === depth &&
        file.mode === mode &&
        file.parent === parent,
    )
  }
  for (const mode of modes) block(rounds.files[mode], rounds.rounds, mode)
  let parent = rounds.files.all
  const blocks = sharedBlocks(rounds)
  check(blocks)
  for (const [index, digest] of blocks.entries()) {
    block(digest, extensionDepths[index], undefined, parent)
    parent = digest
  }
  // Preserve the extra shuffled round in a historical snapshot, including
  // its digest and link to round 60. New searches use only evolved blocks.
  if (rounds.continuation) block(rounds.continuation.digest, 61, undefined, parent)
  const history = JSON.parse(take('tournament-history.json', 2 * MiB))
  check(
    history.version === 1 &&
      history.balance === balance &&
      (history.rounds === undefined || history.rounds === through) &&
      (history.seconds === undefined || history.seconds === rounds.seconds) &&
      (history.generations === undefined || history.generations === settings.generations),
  )
  checkZip(root, names, files)
  return { files, info: { balance, through } }
}

export function packSnapshot(site, path) {
  const { files, info } = collect((name, max) => read(asset(site, name), max))
  const data = {
    version: snapshotVersion,
    files: Array.from(files, ([name, bytes]) => [name, bytes.toString('base64')]),
  }
  const compressed = gzipSync(JSON.stringify(data))
  check(compressed.length <= limit)
  writeFileSync(path, compressed, { flag: 'wx' })
  return info
}

export function restoreSnapshot(path, site, expected = {}) {
  const data = JSON.parse(gunzipSync(read(path, limit), { maxOutputLength: 144 * MiB }))
  check(
    data.version === snapshotVersion &&
      Array.isArray(data.files) &&
      data.files.length <= 1024 &&
      data.files.every((pair) => Array.isArray(pair) && pair.length === 2),
  )
  const encoded = new Map(data.files)
  const { files, info } = collect((name, max) => {
    const text = encoded.get(name)
    check(typeof text === 'string' && text.length <= 4 * Math.ceil(max / 3))
    const bytes = Buffer.from(text, 'base64')
    check(bytes.toString('base64') === text)
    return bytes
  })
  // Reject duplicate and unreferenced members. Preflight every destination
  // before replacing either of the site's placeholder indexes.
  check(files.size === data.files.length)
  if (expected.balance !== undefined) check(info.balance === expected.balance)
  if (expected.through !== undefined) check(info.through === expected.through)
  if (expected.generation !== undefined) check(info.generation === expected.generation)
  const targets = Array.from(files, ([name, bytes]) => [asset(site, name), bytes])
  for (const [target, bytes] of targets) {
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, bytes)
  }
  return info
}
