import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  CardLoadError,
  loadCardSnapshot,
  resolveCardDataMode,
} from '../src/card-repository.ts'

const week15 = JSON.parse(
  readFileSync(new URL('../fixtures/matchweek-15.json', import.meta.url)),
)
const week15Id = 'pl_2026_27_mw15'

function mockResponse(status, payload = week15) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  }
}

test('production mode requires an explicit public or restricted selection', () => {
  assert.equal(resolveCardDataMode(true, 'restricted'), 'development')
  assert.equal(resolveCardDataMode(false, 'public'), 'public')
  assert.equal(resolveCardDataMode(false, 'restricted'), 'restricted')
  assert.equal(resolveCardDataMode(false, undefined), 'unconfigured')
  assert.equal(resolveCardDataMode(false, 'development'), 'unconfigured')
})

test('development loads only the checked-in week 15 fixture', async () => {
  const calls = []
  const card = await loadCardSnapshot(
    week15Id,
    'development',
    new AbortController().signal,
    undefined,
    async (url, init) => {
      calls.push({ url, init })
      return mockResponse(200)
    },
  )

  assert.equal(card.cardId, week15Id)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, '/fixtures/matchweek-15.json')
  assert.equal(calls[0].init.headers['X-Telegram-Init-Data'], undefined)

  await assert.rejects(
    loadCardSnapshot(
      'pl_2025_26_mw15',
      'development',
      new AbortController().signal,
      undefined,
      async () => {
        assert.fail('Unexpected fixture request')
      },
    ),
    (error) => error instanceof CardLoadError && error.kind === 'unavailable',
  )
})

test('public failures never fall back to another source', async () => {
  const calls = []

  await assert.rejects(
    loadCardSnapshot(
      week15Id,
      'public',
      new AbortController().signal,
      undefined,
      async (url) => {
        calls.push(url)
        return mockResponse(403)
      },
    ),
    (error) => error instanceof CardLoadError && error.kind === 'unavailable',
  )

  assert.deepEqual(calls, [`/published/${week15Id}.json`])
})

test('restricted requests use only the API and pass signed initData', async () => {
  const calls = []
  await loadCardSnapshot(
    week15Id,
    'restricted',
    new AbortController().signal,
    'signed-telegram-init-data',
    async (url, init) => {
      calls.push({ url, init })
      return mockResponse(200)
    },
  )

  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, `/api/cards/${week15Id}`)
  assert.equal(
    calls[0].init.headers['X-Telegram-Init-Data'],
    'signed-telegram-init-data',
  )
})

test('unauthorized restricted cards never fall back to public snapshots', async () => {
  const calls = []
  await assert.rejects(
    loadCardSnapshot(
      week15Id,
      'restricted',
      new AbortController().signal,
      'signed-telegram-init-data',
      async (url) => {
        calls.push(url)
        return mockResponse(403)
      },
    ),
    (error) => error instanceof CardLoadError && error.kind === 'unavailable',
  )

  assert.deepEqual(calls, [`/api/cards/${week15Id}`])
})

test('restricted requests without initData fail before fetching', async () => {
  let fetchCalled = false
  await assert.rejects(
    loadCardSnapshot(
      week15Id,
      'restricted',
      new AbortController().signal,
      undefined,
      async () => {
        fetchCalled = true
        return mockResponse(200)
      },
    ),
    (error) => error instanceof CardLoadError && error.kind === 'unavailable',
  )
  assert.equal(fetchCalled, false)
})

test('temporary server errors can be retried; unknown cards stay unavailable', async () => {
  await assert.rejects(
    loadCardSnapshot(
      week15Id,
      'public',
      new AbortController().signal,
      undefined,
      async () => mockResponse(503),
    ),
    (error) => error instanceof CardLoadError && error.kind === 'temporary',
  )
  await assert.rejects(
    loadCardSnapshot(
      week15Id,
      'public',
      new AbortController().signal,
      undefined,
      async () => mockResponse(429),
    ),
    (error) => error instanceof CardLoadError && error.kind === 'temporary',
  )

  await assert.rejects(
    loadCardSnapshot(
      week15Id,
      'public',
      new AbortController().signal,
      undefined,
      async () => mockResponse(404),
    ),
    (error) => error instanceof CardLoadError && error.kind === 'unavailable',
  )
})

test('a valid response for a different card is rejected', async () => {
  await assert.rejects(
    loadCardSnapshot(
      'pl_2025_26_mw15',
      'public',
      new AbortController().signal,
      undefined,
      async () => mockResponse(200),
    ),
    (error) => error instanceof CardLoadError && error.kind === 'unavailable',
  )
})
