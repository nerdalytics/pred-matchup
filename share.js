import { restore } from './match.js'

// Keep the query value bounded independently of the size of the expanded JSON.
const maxValue = 8000
const maxJson = 512 * 1024
const maxPayload = Math.floor(((maxValue - 3) * 3) / 4)

function validate(match) {
  const seat = (p) => Array.isArray(p?.items) && p.items.length === 6
  if (
    !Array.isArray(match?.players) ||
    match.players.length !== 10 ||
    !match.players.every(seat) ||
    !seat(match.trial) ||
    !Array.isArray(match.bans) ||
    match.bans.length !== 4
  ) {
    throw new TypeError('Invalid match structure')
  }
}

// Stop while reading. A tiny link can expand to far more than a scoreboard needs.
async function transform(bytes, codec, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(codec).getReader()
  const chunks = []
  let length = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    length += value.length
    if (length > limit) {
      await reader.cancel()
      throw new RangeError('Match is too large to share')
    }
    chunks.push(value)
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer())
}

function base64url(bytes) {
  if (bytes.length > maxPayload) throw new RangeError('Match is too large to share')
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

// Capture the state before the first await. Use stable IDs, never catalogue positions.
export async function encodeMatch(match) {
  validate(match)
  const json = new TextEncoder().encode(JSON.stringify(match))
  if (json.length > maxJson) throw new RangeError('Match is too large to share')
  if (typeof CompressionStream === 'undefined' || typeof DecompressionStream === 'undefined') {
    return `1j.${base64url(json)}`
  }
  return `1d.${base64url(await transform(json, new CompressionStream('deflate'), maxPayload))}`
}

export async function decodeMatch(db, encoded) {
  if (typeof encoded !== 'string' || encoded.length > maxValue || !/^1[dj]\.[\w-]+$/.test(encoded)) {
    throw new TypeError('Invalid or unsupported match link')
  }
  const payload = encoded.slice(3)
  const binary = atob(payload.replaceAll('-', '+').replaceAll('_', '/'))
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
  if (base64url(bytes) !== payload) throw new TypeError('Invalid match encoding')
  let json = bytes
  if (encoded[1] === 'd') {
    if (typeof DecompressionStream === 'undefined')
      throw new TypeError('This browser cannot open compressed matches')
    json = await transform(bytes, new DecompressionStream('deflate'), maxJson)
  }
  const match = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(json))
  validate(match)
  return restore(db, match)
}
