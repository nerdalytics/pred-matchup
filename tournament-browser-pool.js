import { browserProfiles, duelEvaluator } from './odin-duels.js'
import { wasmHost } from './odin-wasm.js'
import { fightChannel, fightQueue } from './tournament-scheduler.js'

// Helpers each have one slice in flight. If a browser cannot start a
// helper or drops a channel, the coordinator can finish just that slice.
export function browserPool(db, ports = [], module) {
  const evaluate = duelEvaluator(db, wasmHost(module), browserProfiles)
  const helpers = ports.map((port) => {
    const channel = fightChannel(
      (request) =>
        port.postMessage(request.type === 'configure' && module ? { ...request, module } : request),
      () => port.close(),
      30000,
    )
    let disabled = false
    let closed = false
    function fail() {
      disabled = true
      channel.close()
    }
    port.onmessage = ({ data }) => (data?.failed ? fail() : channel.receive(data))
    port.onmessageerror = fail
    return {
      get disabled() {
        return disabled
      },
      fail,
      close() {
        closed = true
        channel.close()
      },
      async send(request) {
        try {
          return await channel.send(request)
        } catch (error) {
          if (closed) throw error
          fail()
          // The local scorer receives its own configure request.
          return request.type === 'configure' ? true : evaluate(request)
        }
      },
    }
  })
  // Dispatch to remote workers first, then use the coordinator CPU too.
  // Yield between local slices so returned results can free another worker.
  const local = {
    async send(request) {
      const result = evaluate(request)
      if (request.type !== 'configure' && helpers.some((h) => !h.disabled))
        await new Promise((resolve) => setTimeout(resolve, 0))
      return result
    },
    close() {},
  }
  const queue = fightQueue([...helpers, local])
  return {
    queue,
    fail(index) {
      helpers[index]?.fail()
    },
  }
}
