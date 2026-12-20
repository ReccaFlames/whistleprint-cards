import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createPublishedCardHandler } from '../server/published-card.ts'

const card = JSON.parse(
  readFileSync(new URL('../fixtures/matchweek-15.json', import.meta.url)),
)

function makeRequest(path, options = {}) {
  return new Request(`https://cards.example${path}`, options)
}

test('serves the current approved card publicly without Telegram credentials', async () => {
  const reads = []
  const handler = createPublishedCardHandler({
    readCurrentApprovedCard: async (cardId) => {
      reads.push(cardId)
      return card
    },
    reportOperationalFailure: (operation) => {
      assert.fail(`Unexpected operation failure: ${operation}`)
    },
  })

  const response = await handler(
    makeRequest(`/published/${card.cardId}.json`),
  )

  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), card)
  assert.deepEqual(reads, [card.cardId])
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
})

test('does not expose missing, invalid or mismatched cards', async () => {
  const failures = []
  const reads = []
  const handler = createPublishedCardHandler({
    readCurrentApprovedCard: async (cardId) => {
      reads.push(cardId)
      if (cardId === 'pl_2025_26_mw15') return null
      return { ...card, cardId: 'pl_2025_26_mw15' }
    },
    reportOperationalFailure: (operation) => failures.push(operation),
  })

  const invalid = await handler(makeRequest('/published/not-a-card.json'))
  const missing = await handler(
    makeRequest('/published/pl_2025_26_mw15.json'),
  )
  const mismatched = await handler(
    makeRequest(`/published/${card.cardId}.json`),
  )

  assert.equal(invalid.status, 400)
  assert.equal(missing.status, 404)
  assert.equal(mismatched.status, 503)
  assert.deepEqual(reads, ['pl_2025_26_mw15', card.cardId])
  assert.deepEqual(failures, ['validate_published_card'])
})

test('reports approved-store failures without exposing internal details', async () => {
  const failures = []
  const handler = createPublishedCardHandler({
    readCurrentApprovedCard: async () => {
      throw new Error('private storage detail')
    },
    reportOperationalFailure: (operation) => failures.push(operation),
  })

  const response = await handler(
    makeRequest(`/published/${card.cardId}.json`),
  )

  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), {
    error: 'published_card_unavailable',
  })
  assert.deepEqual(failures, ['read_published_card'])
})

test('allows only GET requests for published cards', async () => {
  const handler = createPublishedCardHandler({
    readCurrentApprovedCard: async () => {
      assert.fail('Unexpected card read')
    },
    reportOperationalFailure: (operation) => {
      assert.fail(`Unexpected operation failure: ${operation}`)
    },
  })

  const response = await handler(
    makeRequest(`/published/${card.cardId}.json`, { method: 'POST' }),
  )

  assert.equal(response.status, 405)
  assert.equal(response.headers.get('Allow'), 'GET')
})
