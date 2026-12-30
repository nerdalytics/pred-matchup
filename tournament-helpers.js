// The coordinator also scores fights. Leave a logical CPU for the page
// and keep a smaller catalogue/cache footprint on phones and tablets.
export function scoringThreads({ hardwareConcurrency: cores, maxTouchPoints, deviceMemory }) {
  if (!Number.isSafeInteger(cores) || cores < 3 || deviceMemory <= 2) return 1
  const cap = maxTouchPoints > 0 || deviceMemory <= 4 ? 2 : 4
  return Math.min(cap, cores - 1)
}

// The page owns every Worker. A fresh channel per helper isolates each run
// and lets pause or pagehide release all CPU and memory immediately.
export function startHelpers(coordinator, db, balance) {
  const count = Math.min(scoringThreads(navigator), db.heroes.size)
  const helpers = []
  const ports = []
  function close() {
    for (const helper of helpers) helper?.terminate()
    helpers.length = 0
    for (const port of ports) port.close()
    ports.length = 0
  }

  for (let index = 0; index < count - 1; index++) {
    let helper
    try {
      const { port1, port2 } = new MessageChannel()
      helper = new Worker(new URL('./tournament-helper.js', import.meta.url), { type: 'module' })
      function failed(event) {
        event.preventDefault()
        if (!helpers[index]) return
        helpers[index] = null
        helper.terminate()
        coordinator.postMessage({ failed: index })
      }
      helper.onerror = helper.onmessageerror = failed
      helper.postMessage({ db, balance, port: port1 }, [port1])
      helpers.push(helper)
      ports.push(port2)
    } catch {
      helper?.terminate()
      break
    }
  }
  return { ports, close }
}
