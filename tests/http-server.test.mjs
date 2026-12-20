import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  createCardAccess,
  createCardAccessHandler,
} from '../server/card-access.ts'
import { createCardAccessServer } from '../server/http-server.ts'

const card = JSON.parse(
  readFileSync(new URL('../fixtures/matchweek-15.json', import.meta.url)),
)

async function withServer(server, callback) {
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  try {
    await callback(`http://127.0.0.1:${address.port}`)
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()))
    })
  }
}

test('serves only protected API responses through the Node listener', async () => {
  const failures = []
  const access = createCardAccess({
    verifyInitData: async (initData) =>
      initData === 'valid-init-data' ? { userId: '42' } : null,
    getGroupMembership: async () => ({ status: 'member' }),
    readCurrentApprovedCard: async (cardId) =>
      cardId === card.cardId ? card : null,
    reportOperationalFailure: (operation) => failures.push(operation),
  })
  const server = createCardAccessServer(
    createCardAccessHandler(access),
    () => failures.push('http_handler'),
  )

  await withServer(server, async (origin) => {
    const response = await fetch(`${origin}/api/cards/${card.cardId}`, {
      headers: { 'X-Telegram-Init-Data': 'valid-init-data' },
    })
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), card)
    assert.equal(response.headers.get('Cache-Control'), 'no-store, private')

    const denied = await fetch(`${origin}/api/cards/${card.cardId}`)
    assert.equal(denied.status, 401)

    const unknownPath = await fetch(`${origin}/index.html`)
    assert.equal(unknownPath.status, 404)

    const wrongMethod = await fetch(`${origin}/api/cards/${card.cardId}`, {
      method: 'POST',
    })
    assert.equal(wrongMethod.status, 405)
    assert.equal(wrongMethod.headers.get('Allow'), 'GET')
  })

  assert.deepEqual(failures, [])
})

test('returns a generic no-store 500 and reports unexpected handler failures', async () => {
  let failureCount = 0
  const server = createCardAccessServer(async () => {
    throw new Error('private request data')
  }, () => {
    failureCount += 1
  })

  await withServer(server, async (origin) => {
    const response = await fetch(`${origin}/api/cards/${card.cardId}`)
    assert.equal(response.status, 500)
    assert.deepEqual(await response.json(), { error: 'internal_error' })
    assert.equal(response.headers.get('Cache-Control'), 'no-store, private')
  })

  assert.equal(failureCount, 1)
})

test('passes bounded request bodies to handlers and rejects oversized bodies', async () => {
  const server = createCardAccessServer(async (request) => {
    return new Response(await request.text())
  }, () => {
    assert.fail('Unexpected HTTP handler failure.')
  })

  await withServer(server, async (origin) => {
    const accepted = await fetch(`${origin}/api/editorial/drafts`, {
      method: 'PUT',
      body: '{"summary":"synthetic"}',
    })
    assert.equal(accepted.status, 200)
    assert.equal(await accepted.text(), '{"summary":"synthetic"}')

    const tooLarge = await fetch(`${origin}/api/editorial/drafts`, {
      method: 'PUT',
      body: 'x'.repeat(1_000_001),
    })
    assert.equal(tooLarge.status, 413)
    assert.deepEqual(await tooLarge.json(), { error: 'request_too_large' })
    assert.equal(
      tooLarge.headers.get('Cache-Control'),
      'no-store, private',
    )
  })
})
