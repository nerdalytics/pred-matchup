import { scorer } from './tournament-evaluator.js'
import { balanceKey } from './tournament-store.js'

self.onmessage = async ({ data: { db, balance, port } }) => {
  // A helper script can load from another deployment. Never commit a
  // result until this worker has verified its own rules and catalogue.
  try {
    if ((await balanceKey(db)) !== balance) throw new Error('Tournament version changed.')
    const score = scorer(db, 128)
    port.onmessage = ({ data }) => port.postMessage(score(data))
  } catch {
    port.postMessage({ failed: true })
  }
}
