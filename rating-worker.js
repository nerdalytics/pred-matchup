import { rateBuild } from './build-rating.js'

let context
self.onmessage = ({ data }) => {
  if (data.db) context = data
  try {
    const { db, match, build } = context
    self.postMessage({ result: rateBuild(db, match, build, data.enemyId) })
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
