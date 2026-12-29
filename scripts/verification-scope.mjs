// Only ordinary edits to existing artwork or styles qualify. --no-renames
// exposes both paths of a move, and -z keeps unusual filenames unambiguous.
import { execFileSync } from 'node:child_process'

export function verificationScope(base, cwd = process.cwd()) {
  if (!/^[a-f0-9]{40}$/.test(base)) return 'full'
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' })
  // Compare the PR merge commit with its base, or a single push with the
  // previous main. A shallow checkout may lack the start of a longer push.
  if (base !== git('rev-parse', 'HEAD^1').trim()) return 'full'
  const changes = git('diff', '--raw', '--no-renames', '-z', base, 'HEAD', '--').split('\0')
  let scope = 'artwork'
  if (changes.length < 3 || changes.pop() !== '' || changes.length % 2) return 'full'
  for (let i = 0; i < changes.length; i += 2) {
    if (!/^:100644 100644 [a-f0-9]+ [a-f0-9]+ M$/.test(changes[i])) return 'full'
    const path = changes[i + 1]
    if (/^assets\/[a-z0-9-]+\.webp$/.test(path)) continue
    if (!/^[a-z0-9-]+\.css$/.test(path)) return 'full'
    scope = 'styles'
  }
  return scope
}

if (import.meta.main) {
  try {
    console.log(verificationScope(process.argv[2]))
  } catch (error) {
    console.warn('Cannot compare revisions. Running all tests.', error.message)
    console.log('full')
  }
}
