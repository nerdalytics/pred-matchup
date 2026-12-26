import { createSimulator } from './fight.js'

let simulate
self.onmessage = ({ data }) => {
  if (data.db) simulate = createSimulator(data.db)
  self.postMessage({ id: data.id, result: simulate(data.match) })
}
