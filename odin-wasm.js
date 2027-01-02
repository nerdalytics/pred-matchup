import { odinAsset } from './odin-asset.js'
import { browserProfiles, certifiedBalance, duelSignature, summarySize, supportsDuel } from './odin-duels.js'

// A coordinator compiles one module only when a local tournament starts.
// Helpers share compiled code via structured clone, never mutable memory.
export async function loadDuels(balance, config, fetcher = fetch) {
  if (balance !== certifiedBalance || !supportsDuel(config) || typeof WebAssembly === 'undefined') return
  const start = performance.mark('duels-load')
  try {
    const url = new URL(odinAsset, import.meta.url)
    const response = await fetcher(url, {
      cache: odinAsset.includes('/reports/') ? 'no-cache' : 'force-cache',
      signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) return
    // Streaming also rejects extra MIME parameters such as a charset.
    const mime = response.headers.get('Content-Type')?.trim().toLowerCase()
    const module =
      mime === 'application/wasm' && WebAssembly.compileStreaming
        ? await WebAssembly.compileStreaming(response)
        : await WebAssembly.compile(await response.arrayBuffer())
    performance.measure('duels-loaded', { start: start.startTime })
    return module
  } catch {
    // Offline, blocked WebAssembly, interrupted transfer, or a stale site.
    // The local checkpoint can still continue with the same JavaScript rules.
  }
}

export function wasmHost(module, limit = browserProfiles) {
  if (!module) return
  try {
    const { memory, layout_json, layout_size, workspace_size, entrant_size, score_pair } =
      new WebAssembly.Instance(module).exports
    const layout = JSON.parse(
      new TextDecoder().decode(new Uint8Array(memory.buffer, layout_json(), layout_size())),
    )
    const size = entrant_size()
    if (layout.signature !== duelSignature || size !== layout.length * 3 * 8) return
    // Place all host views after the linker's initial memory (stack and data).
    // Only grow once. Every subsequent run reuses the same bounded buffers.
    const scratch = memory.buffer.byteLength
    const stride = workspace_size()
    memory.grow(Math.ceil((stride + size * limit) / 65536))
    const result = new Float64Array(memory.buffer, scratch, 6 * summarySize)
    let active = true,
      started = false
    return {
      layout,
      slot: (i) => new Float64Array(memory.buffer, scratch + stride + i * size, size / 8),
      run(a, b, trial, seconds) {
        if (!active) return
        try {
          if (score_pair(scratch, a.byteOffset, b.byteOffset, trial, seconds)) {
            if (!started) performance.mark('duels-first-score')
            started = true
            return result
          }
        } catch {
          active = false
        }
      },
    }
  } catch {
    // A worker that cannot instantiate the module keeps scoring in JS.
  }
}
