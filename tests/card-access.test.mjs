import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  createCardAccess,
  createCardAccessHandler,
} from '../server/card-access.ts'

const card = JSON.parse(
  readFileSync(new URL('../fixtures/matchweek-15.json', import.meta.url)),
)
const initData = 'verified-init-data'
const cardPath = `/api/cards/${card.cardId}`

function setup() {
  const calls = []
  const failures = []
  const dependencies = {
    verifyInitData: async (value) => {
      calls.push(['verify', value])
      return value === initData ? { userId: '12345' } : null
    },
    getGroupMembership: async (userId) => {
      calls.push(['membership', userId])
      return { status: 'member' }
    },
    readCurrentApprovedCard: async (cardId) => {
      calls.push(['read', cardId])
      return card
    },
    reportOperationalFailure: (operation) => failures.push(operation),
  }
  const handler = createCardAccessHandler(createCardAccess(dependencies))
  return { calls, dependencies, failures, handler }
}

function makeRequest(path = cardPath, options = {}) {
  return new Request(`https://cards.example${path}`, options)
}

test('serves the validated current card and checks membership on every read', async () => {
  const { calls, handler } = setup()

  const first = await handler(
    makeRequest(cardPath, {
      headers: { 'X-Telegram-Init-Data': initData },
    }),
  )
  const second = await handler(
    makeRequest(cardPath, {
      headers: { 'X-Telegram-Init-Data': initData },
    }),
  )

  assert.equal(first.status, 200)
  assert.deepEqual(await first.json(), card)
  assert.equal(second.status, 200)
  assert.equal(calls.filter(([kind]) => kind === 'membership').length, 2)
  assert.equal(calls.filter(([kind]) => kind === 'read').length, 2)
  assert.deepEqual(calls.slice(0, 3).map(([kind]) => kind), [
    'verify',
    'membership',
    'read',
  ])
  assert.equal(first.headers.get('Cache-Control'), 'no-store, private')
  assert.equal(first.headers.get('X-Content-Type-Options'), 'nosniff')
})

test('allows active group members and restricted members only when is_member is true', async () => {
  const allowed = [
    { status: 'creator' },
    { status: 'administrator' },
    { status: 'member' },
    { status: 'restricted', isMember: true },
  ]

  for (const membership of allowed) {
    const { calls, dependencies, handler } = setup()
    dependencies.getGroupMembership = async () => membership

    const response = await handler(
      makeRequest(cardPath, {
        headers: { 'X-Telegram-Init-Data': initData },
      }),
    )

    assert.equal(response.status, 200, JSON.stringify(membership))
    assert.equal(calls.some(([kind]) => kind === 'read'), true)
  }
})

test('denies restricted non-members, left users and kicked users before reading a card', async () => {
  const denied = [
    { status: 'restricted', isMember: false },
    { status: 'left' },
    { status: 'kicked' },
  ]

  for (const membership of denied) {
    const { calls, dependencies, handler } = setup()
    dependencies.getGroupMembership = async () => membership

    const response = await handler(
      makeRequest(cardPath, {
        headers: { 'X-Telegram-Init-Data': initData },
      }),
    )

    assert.equal(response.status, 403, JSON.stringify(membership))
    assert.equal(calls.some(([kind]) => kind === 'read'), false)
  }
})

test('requires Telegram initData and does not check membership or storage when it is invalid', async () => {
  const { calls, handler } = setup()

  const missing = await handler(makeRequest())
  const invalid = await handler(
    makeRequest(cardPath, {
      headers: { 'X-Telegram-Init-Data': 'invalid-init-data' },
    }),
  )

  assert.equal(missing.status, 401)
  assert.equal(invalid.status, 401)
  assert.deepEqual(calls, [['verify', 'invalid-init-data']])
  assert.equal(missing.headers.get('Cache-Control'), 'no-store, private')
})

test('fails closed on malformed identity or membership adapter results', async () => {
  const malformedCases = [
    ['verifyInitData', { userId: 0 }, 'validate_identity'],
    [
      'getGroupMembership',
      { status: 'restricted', isMember: 'true' },
      'check_group_membership',
    ],
  ]

  for (const [adapter, value, operation] of malformedCases) {
    const { dependencies, failures, handler } = setup()
    dependencies[adapter] = async () => value

    const response = await handler(
      makeRequest(cardPath, {
        headers: { 'X-Telegram-Init-Data': initData },
      }),
    )

    assert.equal(response.status, 503)
    assert.deepEqual(failures, [operation])
  }
})

test('rejects invalid IDs before invoking any access adapter', async () => {
  const { calls, handler } = setup()

  const response = await handler(
    makeRequest('/api/cards/not-a-card', {
      headers: { 'X-Telegram-Init-Data': initData },
    }),
  )

  assert.equal(response.status, 400)
  assert.deepEqual(calls, [])
})

test('returns not found only after the caller is authorized', async () => {
  const { calls, dependencies, handler } = setup()
  dependencies.readCurrentApprovedCard = async (cardId) => {
    calls.push(['read', cardId])
    return null
  }

  const response = await handler(
    makeRequest(cardPath, {
      headers: { 'X-Telegram-Init-Data': initData },
    }),
  )

  assert.equal(response.status, 404)
  assert.deepEqual(calls.map(([kind]) => kind), [
    'verify',
    'membership',
    'read',
  ])
})

test('fails closed when the approved store returns an invalid or mismatched card', async () => {
  for (const invalidCard of [
    { ...card, summary: '' },
    { ...card, cardId: 'pl_2025_26_mw15' },
  ]) {
    const { dependencies, failures, handler } = setup()
    dependencies.readCurrentApprovedCard = async () => invalidCard

    const response = await handler(
      makeRequest(cardPath, {
        headers: { 'X-Telegram-Init-Data': initData },
      }),
    )

    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), {
      error: 'card_access_unavailable',
    })
    assert.deepEqual(failures, ['validate_approved_card'])
  }
})

test('maps adapter failures to a non-cacheable unavailable response without leaking error text', async () => {
  const failureCases = [
    ['verifyInitData', 'verify_init_data'],
    ['getGroupMembership', 'check_group_membership'],
    ['readCurrentApprovedCard', 'read_approved_card'],
  ]

  for (const [adapter, operation] of failureCases) {
    const { dependencies, failures, handler } = setup()
    dependencies[adapter] = async () => {
      throw new Error('private token or initData')
    }

    const response = await handler(
      makeRequest(cardPath, {
        headers: { 'X-Telegram-Init-Data': initData },
      }),
    )
    const body = await response.text()

    assert.equal(response.status, 503)
    assert.equal(response.headers.get('Cache-Control'), 'no-store, private')
    assert.equal(body.includes('private token or initData'), false)
    assert.deepEqual(failures, [operation])
  }
})

test('does not fall back for other paths and rejects methods other than GET', async () => {
  const { calls, handler } = setup()

  const otherPath = await handler(
    makeRequest('/published/pl_2026_27_mw15.json', {
      headers: { 'X-Telegram-Init-Data': initData },
    }),
  )
  const post = await handler(
    makeRequest(cardPath, {
      method: 'POST',
      headers: { 'X-Telegram-Init-Data': initData },
    }),
  )

  assert.equal(otherPath.status, 404)
  assert.equal(post.status, 405)
  assert.equal(post.headers.get('Allow'), 'GET')
  assert.equal(calls.length, 0)
})
