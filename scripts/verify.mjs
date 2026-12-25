// Repository checks run offline after npm ci. npm run verify also runs the
// application tests and the separate balance audit.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, relative, resolve, sep } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const read = (file) => readFileSync(resolve(root, file), 'utf8')
const json = (file) => JSON.parse(read(file))
const failures = []
const fail = (file, message) => failures.push(`${file}: ${message}`)

function lint() {
  // The CLI can exit successfully with info-level diagnostics. Inspect both
  // the diagnostics and the summary in case a reporter truncates the list.
  const result = spawnSync(
    process.execPath,
    [
      'node_modules/@biomejs/biome/bin/biome',
      'lint',
      '.',
      '--diagnostic-level=info',
      '--reporter=json',
      '--max-diagnostics=none',
    ],
    { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  )
  if (result.error) throw result.error
  if (!result.stdout) throw new Error(result.stderr || 'Biome returned no report')
  const { summary, diagnostics } = JSON.parse(result.stdout)
  for (const { location, category, message } of diagnostics) {
    fail(`${location?.path ?? 'Biome'}:${location?.start?.line ?? '?'}`, `${category} · ${message}`)
  }
  if (
    result.status !== 0 ||
    !summary.unchanged ||
    ['errors', 'warnings', 'infos', 'diagnosticsNotPrinted'].some((key) => summary[key] !== 0)
  ) {
    fail(
      'Biome',
      `errors=${summary.errors}, warnings=${summary.warnings}, info=${summary.infos}, hidden=${summary.diagnosticsNotPrinted}`,
    )
  }
}

function dependencies() {
  const { devDependencies } = json('package.json')
  const { packages } = json('package-lock.json')
  const locked = packages[''].devDependencies
  for (const name of new Set([...Object.keys(devDependencies), ...Object.keys(locked)])) {
    const version = devDependencies[name]
    if (
      !/^\d+\.\d+\.\d+(?:-[\w.-]+)?$/.test(version) ||
      version !== locked[name] ||
      version !== packages[`node_modules/${name}`]?.version
    ) {
      fail('package.json', `Pin ${name} to the exact version in package-lock.json`)
    }
  }
}

function workflow(file, source) {
  for (const [, action] of source.matchAll(/^\s*(?:-\s*)?uses\s*:\s*['"]?([^\s'"#]+)/gm)) {
    if (action.startsWith('./')) checkLink(file, action, root)
    else if (!/@[a-f0-9]{40}$/i.test(action)) fail(file, `Pin ${action} to a full commit SHA`)
  }
}

function checkLink(file, target, base = dirname(resolve(root, file))) {
  if (/^(?:[a-z][\w+.-]*:|\/\/|#)/i.test(target) || target.includes('${')) return
  const path = resolve(base, decodeURIComponent(target.split(/[?#]/)[0]))
  const local = relative(root, path)
  if (local === 'LICENSE') return
  if (local === '..' || local.startsWith(`..${sep}`) || !existsSync(path)) {
    fail(file, `Missing local target ${target}`)
  }
}

function scan(file) {
  if (file.startsWith('data/') && file.endsWith('.json')) {
    try {
      json(file)
    } catch (error) {
      fail(file, error.message)
    }
    return
  }
  if (!/\.(?:[cm]?js|css|html|md|ya?ml)$/.test(file)) return
  const source = read(file)
  const browserCode = !/^(?:test|qa|scripts)\//.test(file)
  if (file.startsWith('.github/workflows/')) workflow(file, source)
  const links = (pattern) => {
    for (const [, target] of source.matchAll(pattern)) checkLink(file, target)
  }
  if (file.endsWith('.md')) links(/\]\(\s*<?([^\s)>]+)/g)
  // Test fixtures can contain excerpts from third-party pages with their own URLs.
  if (browserCode && /\.(?:html|md|js)$/.test(file)) links(/\b(?:href|src)\s*=\s*['"]([^'"\n]+)['"]/gi)
  if (/\.(?:css|html)$/.test(file)) {
    links(/\burl\(\s*['"]?([^'")\s]+)/gi)
    if (/@(?:media|container)\b/i.test(source.replace(/\/\*[\s\S]*?\*\//g, ''))) {
      fail(file, 'Use intrinsic CSS layout without breakpoints')
    }
  }
  if (/\.[cm]?js$/.test(file)) {
    // Literal relative imports, re-exports, dynamic imports and local resources.
    links(/\b(?:from\s*|import\s*|(?:import|require|fetch|new\s+URL)\s*\(\s*)['"`](\.\.?\/[^'"`\n]*)['"`]/g)
    if (
      browserCode &&
      /\b(?:innerWidth|innerHeight|outerWidth|outerHeight|matchMedia|ResizeObserver|visualViewport|screen\s*\.\s*(?:width|height)|(?:documentElement|body)\s*\.\s*client(?:Width|Height))\b/.test(
        source,
      )
    ) {
      fail(file, 'Use intrinsic layout instead of JavaScript viewport checks')
    }
  }
}

function visit(directory = '') {
  for (const entry of readdirSync(resolve(root, directory), { withFileTypes: true })) {
    if (['.git', 'node_modules', 'reports', 'coverage'].includes(entry.name)) continue
    const path = `${directory}${entry.name}`
    if (entry.isDirectory()) visit(`${path}/`)
    if (entry.isFile()) scan(path)
  }
}

dependencies()
visit()
lint()
if (failures.length) {
  console.error(failures.join('\n'))
  process.exitCode = 1
} else {
  console.log('Checked Biome diagnostics, data JSON, local links, layout and dependency pins.')
}
