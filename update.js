const interval = 10 * 60 * 1000
const maxVersionBytes = 1024
const validBuild = (value) => typeof value === 'string' && /^[a-f0-9]{12}$/.test(value)

async function latestBuild(page) {
  const response = await page.fetch(new URL('version.json', page.location.href), {
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  })
  if (!response.ok || !response.body) return
  const reader = response.body.getReader()
  const bytes = new Uint8Array(maxVersionBytes)
  let length = 0
  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    if (length + value.length > bytes.length) {
      await reader.cancel()
      return
    }
    bytes.set(value, length)
    length += value.length
  }
  const input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)))
  if (validBuild(input?.build)) return input.build
}

// Each check has its own cooldown. No timer runs in the foreground or background.
export function checkOnReturn(page, check, allowed = () => true) {
  let checked = -Infinity
  let pending = false
  async function resume() {
    const now = page.performance.now()
    if (pending || now - checked < interval || page.document.visibilityState !== 'visible' || !allowed())
      return
    checked = now
    pending = true
    try {
      await check()
    } finally {
      pending = false
    }
  }
  page.document.addEventListener('visibilitychange', resume)
  page.addEventListener('pageshow', (event) => {
    if (event.persisted) return resume()
  })
}

// A match can change while the request runs, so check again before reloading.
export function watchForUpdates(canReload = () => true, page = globalThis) {
  const doc = page.document
  const running = doc?.querySelector('meta[name="build"]')?.content
  if (!validBuild(running) || page.location.hostname.endsWith('.invalid')) return
  const marker = `pred-matchup:reloaded-for:${page.location.pathname}`
  async function check() {
    try {
      const target = await latestBuild(page)
      if (!target || target === running || doc.visibilityState !== 'visible' || !canReload()) return
      const storage = page.sessionStorage
      if (storage.getItem(marker) === target) return
      storage.setItem(marker, target)
      if (storage.getItem(marker) === target) page.location.reload()
    } catch {
      // Stay on the current match offline or if a loop guard cannot be stored.
    }
  }

  checkOnReturn(page, check, canReload)
}
