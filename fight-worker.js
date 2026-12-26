import { simulate } from './fight.js'

let db
self.onmessage = ({ data }) => {
  if (data.db) db = data.db
  self.postMessage({ id: data.id, result: simulate(db, data.match) })
}
