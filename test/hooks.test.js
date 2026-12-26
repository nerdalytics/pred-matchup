import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

function repository(t) {
  const temp = mkdtempSync(join(tmpdir(), 'pred hooks '))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const cwd = join(temp, 'checkout')
  const env = {
    PATH: process.env.PATH,
    HOME: temp,
    TMPDIR: temp,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_ALLOW_PROTOCOL: 'file',
    npm_config_offline: 'true',
    npm_config_update_notifier: 'false',
    npm_config_audit: 'false',
    npm_config_fund: 'false',
  }
  mkdirSync(cwd)
  cpSync(new URL('../.githooks', import.meta.url), join(cwd, '.githooks'), { recursive: true })
  const run = (command, ...args) => spawnSync(command, args, { cwd, env, encoding: 'utf8', timeout: 15000 })
  const git = (...args) => {
    const result = run('git', ...args)
    assert.equal(result.status, 0, result.stderr)
    return result.stdout.trim()
  }
  git('init', '--template=', '-b', 'main')
  git('config', 'user.name', 'Local fixture')
  git('config', 'user.email', 'fixture@example.invalid')
  const install = () => run(process.execPath, join(import.meta.dirname, '../scripts/hooks.mjs'))
  return { temp, cwd, install, run, git }
}

test('installation is opt-in and preserves active hooks and inherited Git settings', (t) => {
  const { cwd, git, install } = repository(t)
  const hooks = join(cwd, '.git/hooks')
  mkdirSync(hooks, { recursive: true })
  const existing = join(hooks, 'prepare-commit-msg')
  writeFileSync(existing, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  assert.equal(install().status, 1)
  assert.equal(readFileSync(existing, 'utf8'), '#!/bin/sh\nexit 0\n')
  assert.doesNotMatch(git('config', '--local', '--list'), /hookspath/i)
  rmSync(existing)
  for (const scope of ['--local', '--global']) {
    git('config', scope, 'core.hooksPath', 'custom hooks')
    assert.equal(install().status, 1)
    assert.equal(git('config', '--get', 'core.hooksPath'), 'custom hooks')
    git('config', scope, '--unset', 'core.hooksPath')
  }
  writeFileSync(join(hooks, 'post-commit.sample'), 'example', { mode: 0o755 })
  writeFileSync(join(hooks, 'post-checkout'), 'disabled', { mode: 0o644 })
  assert.equal(install().status, 0)
  assert.equal(install().status, 0)
  assert.equal(git('config', '--local', '--get-all', 'core.hooksPath'), '.githooks')
})

test('commit checks staged files, preserves working changes and blocks failing local pushes', (t) => {
  const { temp, cwd, git, install, run } = repository(t)
  const write = (name, value) => writeFileSync(join(cwd, name), value)
  write(
    'package.json',
    JSON.stringify({
      name: 'fixture',
      private: true,
      scripts: {
        check: 'node validate.cjs staged',
        verify: 'node validate.cjs working',
      },
    }),
  )
  write(
    'validate.cjs',
    `
    const fs = require('node:fs')
    const scope = process.argv[2]
    console.error('checking-' + scope)
    if (!fs.existsSync('node_modules/local-marker')) process.exit(2)
    if (fs.readFileSync('input','utf8') !== scope) process.exit(1)
  `,
  )
  mkdirSync(join(cwd, 'node_modules'))
  write('node_modules/local-marker', 'installed')
  assert.equal(install().status, 0)
  write('input', 'wrong')
  git('add', 'package.json', 'validate.cjs', 'input', '.githooks')
  write('input', 'staged')
  const failed = run('git', 'commit', '-m', 'must fail')
  assert.notEqual(failed.status, 0)
  assert.match(failed.stderr, /checking-staged/)
  assert.equal(git('show', ':input'), 'wrong')
  git('add', 'input')
  write('input', 'different')
  git('commit', '-m', 'staged content passes')
  assert.equal(git('show', 'HEAD:input'), 'staged')
  assert.equal(readFileSync(join(cwd, 'input'), 'utf8'), 'different')
  assert.equal(readdirSync(temp).filter((name) => name.startsWith('pred-matchup-index.')).length, 0)
  const bare = join(temp, 'destination.git')
  git('init', '--bare', '--template=', bare)
  const blocked = run('git', 'push', bare, 'main')
  assert.notEqual(blocked.status, 0)
  assert.match(blocked.stderr, /checking-working/)
  assert.equal(git('ls-remote', bare, 'refs/heads/main'), '')
  write('input', 'working')
  git('push', bare, 'main')
  assert.equal(git('ls-remote', bare, 'refs/heads/main').split('\t')[0], git('rev-parse', 'HEAD'))
})
