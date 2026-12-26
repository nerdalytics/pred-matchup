import { spawnSync } from 'node:child_process'
import { accessSync, constants, existsSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { join } from 'node:path'

function git(...args) {
  const result = spawnSync('git', args, { encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.status === 1 && args.includes('--get-all')) return []
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'Git command failed')
  return result.stdout.trimEnd().split('\n')
}

function executable(path) {
  if (!statSync(path).isFile()) return false
  try {
    accessSync(path, constants.X_OK)
    return true
  } catch (error) {
    if (error.code !== 'EACCES') throw error
    return false
  }
}

function install() {
  const folder = '.githooks'
  const [root] = git('rev-parse', '--show-toplevel')
  if (realpathSync(root) !== realpathSync('.')) throw new Error('Run from the root of the project checkout.')
  for (const name of ['pre-commit', 'pre-push']) {
    if (!executable(join(folder, name))) throw new Error(`Missing executable hook: ${name}`)
  }
  // Inspect all scopes, including inherited global and worktree configuration.
  const paths = git('config', '--get-all', 'core.hooksPath')
  if (paths.some((path) => path !== folder)) throw new Error('Existing core.hooksPath preserved.')
  if (paths.length) return
  const [hooks] = git('rev-parse', '--git-path', 'hooks')
  if (existsSync(hooks)) {
    const active = readdirSync(hooks).some(
      (name) => !name.endsWith('.sample') && executable(join(hooks, name)),
    )
    if (active) throw new Error('Existing executable Git hooks preserved.')
  }
  git('config', '--local', 'core.hooksPath', folder)
}

try {
  install()
  console.log('Pred Matchup Git hooks enabled.')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
