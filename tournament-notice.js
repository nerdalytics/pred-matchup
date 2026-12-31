import { balanceKey } from './tournament-balance.js'
import { extensionDepths, sharedBlocks, sharedRounds } from './tournament-depths.js'
import { hex, readIndex, roundCache, validIndex } from './tournament-index.js'
import { generationLimit } from './endgame.js'
import { endgameIndex } from './published-endgame.js'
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
  // The initial field has generation 0. Keep it distinguishable from
  // a never-opened publication and from the older round counter.
  let endgame = false
  let balance,
    seen = 0,
    available = 0
  const key = () =>
    `pred-matchup:${endgame ? 'endgame' : 'shared-rounds'}:${page.location.pathname}:${balance}`

  function selectEndgame() {
    if (endgame) return
    endgame = true
    available = -1
    seen = -1
  }

  function readSeen() {
    try {
      const text = page.localStorage.getItem(key())
      if (text === null) return
      const value = Number(text)
      if (endgame ? Number.isInteger(value) && value >= 0 && value <= generationLimit : supported(value))
        seen = Math.max(seen, value)
    } catch {
      // Private browsing may allow only the in-memory marker.
    }
  }

  function render() {
    for (const listener of listeners) listener(available, Math.max(0, available - seen), endgame, seen)
  }

  // Remember only shared rounds the user actually opened or dismissed.
  // A local challenger may have a completely different schedule.
  function acknowledge(current, rounds) {
    if (endgame || !supported(rounds)) return
    remember(current, rounds)
  }

  function acknowledgeEndgame(current, generation) {
    if (!Number.isInteger(generation) || generation < 0 || generation > generationLimit) return
    selectEndgame()
    remember(current, generation)
  }

  function remember(current, rounds) {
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
      if (endgameIndex(file)) {
        if (page.document.visibilityState !== 'visible') return
        selectEndgame()
        readSeen()
        available = file.balance === balance ? file.generation : -1
        render()
        return
      }
      if (endgame) return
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
    listener(available, Math.max(0, available - seen), endgame, seen)
  }
  return { acknowledge, acknowledgeEndgame, subscribe, dismiss: () => remember(balance, available) }
}

export function bindRoundNotice(root, updates, view, signal) {
  if (!root) return
  root.innerHTML = `<span role="status"></span>
    <button class="link" data-view-rounds>View results</button>
    <button data-dismiss-rounds aria-label="Dismiss tournament update">×</button>`
  root.querySelector('[data-view-rounds]').onclick = view
  root.querySelector('[data-dismiss-rounds]').onclick = updates.dismiss
  updates.subscribe((total, count, endgame, seen) => {
    root.hidden = !count
    if (endgame) {
      const current = total
        ? `Endgame · Generation ${total} of ${generationLimit}`
        : 'Endgame · Initial standings'
      const added = `${count} new generation${count === 1 ? '' : 's'}`
      root.querySelector('span').textContent = seen < 0 ? current : `${current} · ${added}`
      return
    }
    const label = root.closest('.tournament') ? 'rounds' : 'tournament rounds'
    root.querySelector('span').textContent =
      count === total ? `${total} ${label} available` : `${count} new ${label} · ${total} total`
  }, signal)
}
