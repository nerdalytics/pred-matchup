import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { verificationScope } from '../scripts/verification-scope.mjs'

test('only modifications to existing artwork and styles qualify for focused verification', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'pred-scope-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const env = { PATH: process.env.PATH, HOME: cwd }
  const git = (...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim()
  const file = (name) => join(cwd, name)
  const edit = (name) => writeFileSync(file(name), base)
  const commit = () => {
    git('add', '-A')
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '--no-gpg-sign',
      '--allow-empty',
      '-qm',
      'fixture',
    )
    return git('rev-parse', 'HEAD')
  }
  git('init', '-q')
  mkdirSync(file('assets'))
  const image = 'assets/valley.webp'
  for (const name of [image, 'style.css', 'match.js']) writeFileSync(file(name), 'old')
  let base = commit()
  const check = (scope, change) => {
    change()
    const previous = base
    base = commit()
    assert.equal(verificationScope(previous, cwd), scope)
  }
  check('artwork', () => edit(image))
  assert.equal(verificationScope(undefined, cwd), 'full')
  assert.equal(verificationScope('0'.repeat(40), cwd), 'full')
  check('styles', () => edit('style.css'))
  check('styles', () => [edit(image), edit('style.css')])
  check('full', () => [edit(image), edit('match.js')])
  check('full', () => edit('assets/added.webp'))
  check('full', () => renameSync(file('assets/added.webp'), file('assets/moved.webp')))
  check('full', () => rmSync(file('assets/moved.webp')))
  check('full', () => {
    rmSync(file(image))
    symlinkSync('../match.js', file(image))
  })
  check('full', () => {})
})
