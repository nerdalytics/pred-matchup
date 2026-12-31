import { balanceKey } from './tournament-balance.js'
import { extensionDepths, sharedBlocks, sharedRounds } from './tournament-depths.js'
import { hex, readIndex, roundCache, validIndex } from './tournament-index.js'
import { checkOnReturn } from './update.js'

// Announce only a complete, supported generation. In particular, the archived
// shuffled round 61 never counts as a new generation.
function depth(file, balance) {
  if (!validIndex(file, 'all') || file.balance !== balance) return 0
  const blocks = sharedBlocks(file)
  if (!blocks?.every(hex) || new Set([file.files.all, ...blocks]).size !== blocks.length + 1) return 0
  if (!blocks.length) return sharedRounds
  return extensionDepths[blocks.length - 1] === file.through ? file.through : 0
}

function supported(rounds) {
  return rounds === sharedRounds || extensionDepths.includes(rounds)
}

export function watchRounds(db, page = globalThis, cache = roundCache) {
  const listeners = new Set()
  let balance,
    seen = 0,
    available = 0
  const key = () => `pred-matchup:shared-rounds:${page.location.pathname}:${balance}`

  function readSeen() {
    try {
      const value = Number(page.localStorage.getItem(key()))
      if (supported(value)) seen = Math.max(seen, value)
    } catch {
      // Private browsing may allow only the in-memory marker.
    }
  }

  function render() {
    for (const listener of listeners) listener(available, Math.max(0, available - seen))
  }

  // Remember only shared rounds the user actually opened or dismissed.
  // A local challenger may have a completely different schedule.
  function acknowledge(current, rounds) {
    if (!supported(rounds)) return
    balance ??= current
    if (balance !== current || rounds <= seen) return
    readSeen()
    seen = Math.max(seen, rounds)
    try {
      page.localStorage.setItem(key(), String(seen))
    } catch {
      // A full store still leaves the notice dismissed on this page.
    }
    render()
  }

  page.addEventListener('storage', (event) => {
    if (balance && event.key === key()) {
      readSeen()
      render()
    }
  })

  async function check() {
    try {
      const file = await readIndex((url) =>
        page.fetch(url, {
          cache: 'no-cache',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(8000),
        }),
      )
      if (!file) return
      balance ??= await balanceKey(db)
      const published = depth(file, balance)
      if (!published) {
        if (available && validIndex(file, 'all') && file.balance !== balance) {
          available = 0
          render()
        }
        return
      }
      readSeen()
      if (!seen && !available) {
        // One-time migration for browsers with a verified pre-notification cache.
        const previous = await cache('all').catch(() => undefined)
        acknowledge(balance, depth(previous?.index, balance))
      }
      if (page.document.visibilityState !== 'visible') return
      available = published
      render()
    } catch {
      // Keep playing through offline, incomplete or malformed publications.
    }
  }
  checkOnReturn(page, check)

  function subscribe(listener, signal) {
    listeners.add(listener)
    signal?.addEventListener('abort', () => listeners.delete(listener), { once: true })
    listener(available, Math.max(0, available - seen))
  }
  return { acknowledge, subscribe, dismiss: () => acknowledge(balance, available) }
}

export function bindRoundNotice(root, updates, view, signal) {
  if (!root) return
  root.innerHTML = `<span role="status"></span>
    <button class="link" data-view-rounds>View results</button>
    <button data-dismiss-rounds aria-label="Dismiss tournament update">×</button>`
  root.querySelector('[data-view-rounds]').onclick = view
  root.querySelector('[data-dismiss-rounds]').onclick = updates.dismiss
  updates.subscribe((total, count) => {
    root.hidden = !count
    const label = root.closest('.tournament') ? 'rounds' : 'tournament rounds'
    root.querySelector('span').textContent =
      count === total ? `${total} ${label} available` : `${count} new ${label} · ${total} total`
  }, signal)
}
