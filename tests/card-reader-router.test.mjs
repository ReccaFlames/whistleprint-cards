import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createCardReaderRouter,
  resolveCardReaderMode,
} from '../server/card-reader-router.ts'

function makeRequest(path) {
  return new Request(`https://cards.example${path}`)
}

test('requires an explicit supported card reader mode', () => {
  assert.equal(resolveCardReaderMode('public'), 'public')
  assert.equal(resolveCardReaderMode('restricted'), 'restricted')
  assert.throws(
    () => resolveCardReaderMode(undefined),
    /CARDS_CARD_ACCESS_MODE must be public or restricted/,
  )
  assert.throws(
    () => resolveCardReaderMode('development'),
    /CARDS_CARD_ACCESS_MODE must be public or restricted/,
  )
})

test('public mode serves published-card routes and rejects restricted reads', async () => {
  const calls = []
  const handler = createCardReaderRouter('public', async (request) => {
    calls.push(new URL(request.url).pathname)
    return new Response('public card')
  })

  const published = await handler(
    makeRequest('/published/pl_2026_27_mw15.json'),
  )
  const restricted = await handler(
    makeRequest('/api/cards/pl_2026_27_mw15'),
  )

  assert.equal(published.status, 200)
  assert.equal(await published.text(), 'public card')
  assert.equal(restricted.status, 404)
  assert.deepEqual(calls, ['/published/pl_2026_27_mw15.json'])
})

test('restricted mode serves protected-card routes and rejects published reads', async () => {
  const calls = []
  const handler = createCardReaderRouter('restricted', async (request) => {
    calls.push(new URL(request.url).pathname)
    return new Response('restricted card')
  })

  const restricted = await handler(
    makeRequest('/api/cards/pl_2026_27_mw15'),
  )
  const published = await handler(
    makeRequest('/published/pl_2026_27_mw15.json'),
  )

  assert.equal(restricted.status, 200)
  assert.equal(await restricted.text(), 'restricted card')
  assert.equal(published.status, 404)
  assert.deepEqual(calls, ['/api/cards/pl_2026_27_mw15'])
})
