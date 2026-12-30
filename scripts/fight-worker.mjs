import { parentPort, workerData as db } from 'node:worker_threads'
import { scorer } from '../tournament-evaluator.js'

const score = scorer(db)
parentPort.on('message', (request) => parentPort.postMessage(score(request)))
