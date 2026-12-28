import assert from 'node:assert/strict'
import test from 'node:test'
import { perkImage } from '../perk-images.js'
import heroAugments from '../data/augments.json' with { type: 'json' }
import blessings from '../data/blessings.json' with { type: 'json' }

test('every selectable augment and minor blessing resolves to a Pred.gg icon', () => {
  const augments = Object.values(heroAugments).flat()
  const minors = Object.values(blessings.eternals).flatMap((eternal) => eternal.minor.flat())
  const choices = [...augments, ...minors]
  assert.equal(new Set(choices.map(({ id }) => id)).size, choices.length)
  for (const entry of choices)
    assert.match(perkImage(entry), /^https:\/\/pred\.gg\/assets\/[0-9a-f]{16}_128\.webp$/, entry.id)
})

test('icon lookup distinguishes active hero perks and minor blessings from unrelated namesakes', () => {
  assert.equal(perkImage({ id: 'wrath-unleashed' }), 'https://pred.gg/assets/41fdf4ee67bcc47a_128.webp')
  assert.equal(perkImage({ id: 'voracity' }), 'https://pred.gg/assets/b81d07b926bf46d8_128.webp')
  assert.equal(perkImage({ id: 'libellus', image: 'current.webp' }), 'current.webp')
  assert.equal(perkImage({ id: 'constructor' }), undefined)
  assert.equal(perkImage({ id: 'missing' }), undefined)
  assert.equal(perkImage(undefined), undefined)
})
