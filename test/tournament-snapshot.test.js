import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { hash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  truncateSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { gunzipSync, gzipSync } from 'node:zlib'
import { publish, restore as restorePages, snapshotKey } from '../scripts/tournament-pages.mjs'
import { packSnapshot, restoreSnapshot, snapshotVersion } from '../scripts/tournament-snapshot.mjs'

const sha = (bytes) => hash('sha256', bytes)
const balance = sha('published balance')
const settings = { hero: 'all', role: 'auto', goal: 'all', opponent: '', generations: 3, seconds: 20 }
const overall = 'rankings/overall.json'
const counter = 'counter/kira.json'
const rounds = 'tournament-results.json'
const history = 'tournament-history.json'

function fixture(t, through = 60) {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'pred-snapshot-'))
  t.after(() => temp.remove())
  const site = join(temp.path, 'site')
  const target = join(temp.path, 'target')
  const archive = join(temp.path, 'snapshot.gz')
  const path = (name) => join(site, 'data', name)
  const write = (name, data) => {
    mkdirSync(dirname(path(name)), { recursive: true })
    writeFileSync(path(name), data)
  }
  function ranking(goal, opponent = '') {
    return JSON.stringify({
      version: 2,
      mode: 'evolution',
      balance,
      complete: true,
      settings: { ...settings, goal, opponent },
    })
  }
  const a = ranking('overall')
  const b = ranking('opponent', 'kira')
  const index = { version: 1, balance, settings, files: { [overall]: sha(a), [counter]: sha(b) } }
  const revision = sha(JSON.stringify(index))
  const root = `tournaments/${revision}/`
  write('rankings.json', JSON.stringify({ ...index, revision }))
  write(root + overall, a)
  write(root + counter, b)
  const zip = () =>
    execFileSync('python3', [join(import.meta.dirname, '../scripts/ranking-archive.py'), counter, overall], {
      cwd: path(root),
    })
  zip()
  const block = (depth, mode, parent) => {
    const bytes = gzipSync(JSON.stringify({ version: 1, balance, seconds: 20, rounds: depth, mode, parent }))
    const digest = sha(bytes)
    write(`rounds/${digest}.bin`, bytes)
    return digest
  }
  const files = { all: block(40, 'all'), profiles: block(40, 'profiles'), fit: block(40, 'fit') }
  const shared = { version: 3, seconds: 20, rounds: 40, balance, files }
  if (through > 40) {
    shared.extensions = []
    for (let depth = 50; depth <= through; depth += 10) {
      shared.through = depth
      shared.extensions.push(block(depth, undefined, shared.extensions.at(-1) ?? files.all))
    }
    if (through === 61)
      shared.continuation = { through: 61, digest: block(61, undefined, shared.extensions[1]) }
  }
  write(rounds, JSON.stringify(shared))
  write(history, JSON.stringify({ version: 1, balance, rounds: through, seconds: 20, generations: 3 }))
  const pack = () => packSnapshot(site, archive)
  const restore = () => restoreSnapshot(archive, target)
  return { site, path, target, archive, root, index, shared, write, pack, restore }
}

test('snapshot copies only referenced static data and preserves every byte through round 200', (t) => {
  for (const through of [40, 50, 60, 61, 70, 80, 90, 100, 110, 200]) {
    const { path, target, archive, write, pack, restore } = fixture(t, through)
    write('ranked-form.json', 'unrelated deployment data')
    write('rounds/unreferenced.bin', 'unused checkpoint')
    mkdirSync(join(target, 'data'), { recursive: true })
    writeFileSync(join(target, 'data/rankings.json'), 'null')
    assert.deepEqual(pack(), { balance, through })
    assert.deepEqual(restore(), { balance, through })
    const snapshot = JSON.parse(gunzipSync(readFileSync(archive)))
    assert.equal(snapshot.version, snapshotVersion)
    assert.equal(snapshot.files.length, 9 + Math.ceil((through - 40) / 10))
    for (const [name] of snapshot.files)
      assert.deepEqual(readFileSync(join(target, 'data', name)), readFileSync(path(name)))
    assert.equal(existsSync(join(target, 'data/ranked-form.json')), false)
    assert.equal(existsSync(join(target, 'data/rounds/unreferenced.bin')), false)
  }
  assert.throws(fixture(t, 210).pack, /Invalid tournament snapshot/)
})

test('a legacy shuffled round 61 remains available as read-only history', (t) => {
  const { site, target, archive, pack } = fixture(t, 61)
  pack()
  const snapshot = readFileSync(archive)
  const tag = `${snapshotKey(balance)}-61`
  const asset = {
    name: 'tournament-pages.json.gz',
    size: snapshot.length,
    state: 'uploaded',
    digest: `sha256:${sha(snapshot)}`,
  }
  const exec = (cmd, args) => {
    assert.equal(cmd, 'gh')
    if (args[1] === '--include')
      throw Object.assign(new Error('Not found'), { status: 1, stdout: 'HTTP/2 404 Not Found\n' })
    if (args[1] === 'download') {
      assert.equal(args[2], tag)
      return writeFileSync(args.at(-1), snapshot)
    }
    assert.equal(args[0], 'api')
    return JSON.stringify([{ tag_name: tag, draft: false, assets: [asset] }])
  }
  assert.deepEqual(restorePages(target, `${archive}.history`, '2'.repeat(64), exec), {
    status: 'previous',
    tag,
  })
  assert.throws(() => publish(site, `${archive}.new`, balance, '1'.repeat(40), exec), /publication depth/)
})

test('packing rejects unsafe manifest paths, missing assets, bad digests and oversized history', (t) => {
  const { root, archive, path, write, pack, index } = fixture(t)
  const original = readFileSync(path('rankings.json'))
  const files = { 'counter/../../escape.json': sha('unrelated'), ...index.files }
  const changed = { ...index, files }
  write('rankings.json', JSON.stringify({ ...changed, revision: sha(JSON.stringify(changed)) }))
  assert.throws(pack, /Invalid tournament snapshot/)
  write('rankings.json', JSON.stringify({ ...index, revision: sha('different revision') }))
  assert.throws(pack, /Invalid/)
  write('rankings.json', original)
  const shard = readFileSync(path(root + overall))
  write(root + overall, 'different shard')
  assert.throws(pack, /Invalid/)
  write(root + overall, shard)
  truncateSync(path(history), 2 * 1024 * 1024 + 1)
  assert.throws(pack, /Invalid/)
  rmSync(path(history))
  assert.throws(pack, /ENOENT/)
  assert.equal(existsSync(archive), false)
})

test('ZIP verification checks every member, allows stored bytes and rejects duplicates and edits', (t) => {
  const { root, archive, path, pack, restore } = fixture(t)
  const zip = (first, second, change = '') =>
    execFileSync(
      'python3',
      [
        '-I',
        '-c',
        `
import sys, zipfile
from pathlib import Path
with zipfile.ZipFile("rankings.zip", "w") as archive:
    archive.writestr(sys.argv[1], Path("rankings/overall.json").read_bytes())
    original = Path("counter/kira.json").read_bytes()
    archive.writestr(sys.argv[2], sys.argv[3].encode() or original)
`,
        first,
        second,
        change,
      ],
      { cwd: path(root), stdio: 'pipe' },
    )
  for (const name of [overall, '../../outside', 'extra.json']) {
    zip(overall, name)
    assert.throws(pack, /rankings ZIP/)
  }
  const text = readFileSync(path(root + counter), 'utf8')
  for (const change of ['short', text.replace('kira', 'hero')]) {
    zip(overall, counter, change)
    assert.throws(pack, /rankings ZIP/)
  }
  assert.equal(existsSync(archive), false)
  zip(overall, counter)
  pack()
  assert.deepEqual(restore(), { balance, through: 60 })
})

test('invalid snapshot members, metadata or checkpoint links never partially replace the staged site', (t) => {
  const { target, archive, shared, pack, restore } = fixture(t)
  pack()
  const source = JSON.parse(gunzipSync(readFileSync(archive)))
  const data = join(target, 'data')
  mkdirSync(data, { recursive: true })
  writeFileSync(join(data, 'rankings.json'), 'null')
  const replace = (files, name, body) => {
    files.find(([key]) => key === name)[1] = Buffer.from(JSON.stringify(body)).toString('base64')
  }
  for (const edit of [
    (s) => {
      s.version++
    },
    (s) => s.files.pop(),
    (s) => s.files.push(s.files[0]),
    (s) => s.files.push(['../../escape.json', 'AAAA']),
    (s) => {
      s.files[0][1] += '!'
    },
    (s) => replace(s.files, rounds, { ...shared, version: 4 }),
    (s) => replace(s.files, rounds, { ...shared, through: 50 }),
    (s) => replace(s.files, history, { version: 1, balance: sha('another balance') }),
    (s) => replace(s.files, history, { version: 2, balance }),
    (s) => replace(s.files, history, { version: 1, balance, rounds: 40 }),
    (s) => {
      s.files.find(([name]) => name.endsWith('.bin'))[1] = 'AAAA'
    },
    (s) => {
      const file = s.files.find(([name]) => name.includes(shared.extensions[1]))
      const block = JSON.parse(gunzipSync(Buffer.from(file[1], 'base64')))
      const bytes = gzipSync(JSON.stringify({ ...block, parent: shared.files.all }))
      file[0] = `rounds/${sha(bytes)}.bin`
      file[1] = bytes.toString('base64')
      replace(s.files, rounds, { ...shared, extensions: [shared.extensions[0], sha(bytes)] })
    },
  ]) {
    const snapshot = structuredClone(source)
    edit(snapshot)
    writeFileSync(archive, gzipSync(JSON.stringify(snapshot)))
    assert.throws(restore, /Invalid/)
    assert.deepEqual(readdirSync(data), ['rankings.json'])
    assert.equal(readFileSync(join(data, 'rankings.json'), 'utf8'), 'null')
  }
  assert.equal(existsSync(join(dirname(target), 'escape.json')), false)
})

test('preflight rejects linked destinations before touching any output file', (t) => {
  const { path, pack, restore, target } = fixture(t)
  pack()
  mkdirSync(join(target, 'data'), { recursive: true })
  symlinkSync(path('rounds'), join(target, 'data/rounds'), 'dir')
  assert.throws(restore, /Invalid/)
  assert.deepEqual(readdirSync(join(target, 'data')), ['rounds'])
})

test('checkpoint inflation and snapshot file sizes are bounded', (t) => {
  const { archive, shared, write, pack, restore } = fixture(t)
  const bytes = gzipSync(Buffer.alloc(8 * 1024 * 1024 + 1))
  const digest = sha(bytes)
  write(`rounds/${digest}.bin`, bytes)
  write(rounds, JSON.stringify({ ...shared, files: { ...shared.files, all: digest } }))
  assert.throws(pack, { code: 'ERR_BUFFER_TOO_LARGE' })
  assert.equal(existsSync(archive), false)
  writeFileSync(archive, '')
  truncateSync(archive, 96 * 1024 * 1024 + 1)
  assert.throws(restore, /Invalid/)
})

test('a base snapshot can still be published and extended', (t) => checkPublication(t, 40))
test('round 90 extends and provides a fallback after a broken round 100', (t) => checkPublication(t, 90))
test('round 200 restores by exact tag and as archived history', (t) => checkPublication(t, 200))

function checkPublication(t, through) {
  const { site, target, archive } = fixture(t, through)
  const key = snapshotKey(balance)
  const tag = `${key}-${through}`
  let stored
  let uploads = 0
  let broken = false
  let history = false
  const release = (tag_name, digest) => ({
    tag_name,
    draft: false,
    assets: [
      {
        name: 'tournament-pages.json.gz',
        size: stored.length,
        state: 'uploaded',
        digest: `sha256:${digest}`,
      },
    ],
  })
  const exec = (cmd, args) => {
    assert.equal(cmd, 'gh')
    if (args[1] === '--include') {
      const id = args.at(-1).split('/').at(-1)
      if (stored && (id === tag || (broken && id === `${key}-100`)))
        return `HTTP/2 200 OK\n\n${JSON.stringify(release(id, id === tag ? sha(stored) : balance))}`
      throw Object.assign(new Error('Not found'), { status: 1, stdout: 'HTTP/2 404 Not Found\n' })
    }
    if (args[1] === 'create') {
      uploads++
      stored = readFileSync(args[3])
    } else if (args[1] === 'download') {
      writeFileSync(args.at(-1), stored)
    } else {
      assert.ok(history)
      return JSON.stringify([release(tag, sha(stored))])
    }
  }
  assert.equal(publish(site, archive, balance, '1'.repeat(40), exec), tag)
  assert.equal(publish(site, `${archive}.retry`, balance, '2'.repeat(40), exec), tag)
  assert.equal(uploads, 1)
  const status = through === 200 ? 'current' : 'extend'
  assert.deepEqual(restorePages(target, `${archive}.download`, balance, exec), { status, tag })
  if (through === 90) {
    broken = true
    assert.deepEqual(restorePages(target, `${archive}.download`, balance, exec), { status: 'fallback', tag })
  }
  history = true
  assert.deepEqual(restorePages(target, `${archive}.download`, '2'.repeat(64), exec), {
    status: 'previous',
    tag,
  })
  assert.deepEqual(readFileSync(join(target, 'data', rounds)), readFileSync(join(site, 'data', rounds)))
}
