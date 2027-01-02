import { browserProfiles, certifiedBalance, duelEvaluator } from './odin-duels.js'
import { wasmHost } from './odin-wasm.js'
import { balanceKey } from './tournament-store.js'

self.onmessage = async ({ data: { db, balance, port } }) => {
  // A helper script can load from another deployment. Never commit a
  // result until this worker has verified its own rules and catalogue.
  try {
    if ((await balanceKey(db)) !== balance) throw new Error('Tournament version changed.')
    // A browser may accept a module at the sender but fail to deserialize
    // it at the receiving port. Release this slice without a 30s timeout.
    port.onmessageerror = () => port.postMessage({ failed: true })
    let evaluate
    port.onmessage = ({ data }) => {
      if (!evaluate) {
        const host = balance === certifiedBalance && wasmHost(data.module)
        evaluate = duelEvaluator(db, host, browserProfiles)
      }
      port.postMessage({ id: data.id, generation: data.generation, result: evaluate(data) })
    }
  } catch {
    port.postMessage({ failed: true })
  }
}
