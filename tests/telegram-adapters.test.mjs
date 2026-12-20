import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import test from 'node:test'
import {
  createTelegramInitDataVerifier,
  createTelegramMembershipAdapter,
} from '../server/telegram-adapters.ts'

const botToken = '123456:TEST_token'
const signedInitData =
  'auth_date=1700000100&query_id=q1&signature=third-party-placeholder&user=%7B%22id%22%3A42%2C%22first_name%22%3A%22Ada%22%7D&hash=ef814e655ce60561a6744e6c44985945e441a4705cb597436aefcba9e33da69b'

function createVerifier(options = {}) {
  return createTelegramInitDataVerifier({
    botToken,
    maxAgeSeconds: 300,
    nowSeconds: () => 1_700_000_200,
    ...options,
  })
}

function signInitData(fields) {
  const dataCheckString = Object.entries(fields)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n')
  const secretKey = createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest()
  const hash = createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex')

  return new URLSearchParams({ ...fields, hash }).toString()
}

function telegramResponse(result, options = {}) {
  return new Response(JSON.stringify({ ok: true, result }), {
    status: 200,
    ...options,
  })
}

test('verifies a fixed Telegram HMAC vector and returns only the signed user ID', async () => {
  const verify = createVerifier()

  assert.deepEqual(await verify(signedInitData), { userId: '42' })
})

test('rejects tampered, duplicated, stale and future initData', async () => {
  const tampered = new URLSearchParams(signedInitData)
  tampered.set('user', JSON.stringify({ id: 43, first_name: 'Ada' }))
  const duplicated = `${signedInitData}&auth_date=1700000100`

  assert.equal(await createVerifier()(tampered.toString()), null)
  assert.equal(await createVerifier()(duplicated), null)
  assert.equal(
    await createVerifier({ nowSeconds: () => 1_700_000_401 })(signedInitData),
    null,
  )
  assert.equal(
    await createVerifier({ nowSeconds: () => 1_700_000_099 })(signedInitData),
    null,
  )
})

test('rejects unsafe user IDs and requires an explicit positive freshness limit', async () => {
  const invalidUser = signInitData({
    auth_date: '1700000100',
    user: JSON.stringify({ id: Number.MAX_SAFE_INTEGER + 1 }),
  })

  assert.equal(await createVerifier()(invalidUser), null)
  assert.throws(
    () => createTelegramInitDataVerifier({ botToken, maxAgeSeconds: 0 }),
    /positive Telegram initData maximum age/,
  )
})

test('queries getChatMember for the configured group on every call', async () => {
  const calls = []
  const adapter = createTelegramMembershipAdapter({
    botToken,
    groupId: '-1001234567890',
    fetchImpl: async (url, init) => {
      calls.push({ url, init })
      return telegramResponse({ status: 'restricted', is_member: true })
    },
  })

  assert.deepEqual(await adapter('42'), {
    status: 'restricted',
    isMember: true,
  })
  assert.deepEqual(await adapter('42'), {
    status: 'restricted',
    isMember: true,
  })
  assert.equal(calls.length, 2)
  assert.equal(
    calls[0].url,
    `https://api.telegram.org/bot${botToken}/getChatMember`,
  )
  assert.equal(calls[0].init.method, 'POST')
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    chat_id: '-1001234567890',
    user_id: 42,
  })
  assert.ok(calls[0].init.signal instanceof AbortSignal)
})

test('maps Telegram member statuses without granting access to unsupported statuses', async () => {
  const cases = [
    [{ status: 'creator' }, { status: 'creator' }],
    [{ status: 'administrator' }, { status: 'administrator' }],
    [{ status: 'member' }, { status: 'member' }],
    [{ status: 'restricted', is_member: true }, { status: 'restricted', isMember: true }],
    [{ status: 'restricted', is_member: false }, { status: 'restricted', isMember: false }],
    [{ status: 'left' }, { status: 'left' }],
    [{ status: 'kicked' }, { status: 'kicked' }],
  ]

  for (const [result, expected] of cases) {
    const adapter = createTelegramMembershipAdapter({
      botToken,
      groupId: '-1001234567890',
      fetchImpl: async () => telegramResponse(result),
    })
    assert.deepEqual(await adapter('42'), expected)
  }
})

test('fails closed on Telegram API errors and keeps token text out of errors', async () => {
  const fetchResults = [
    async () => new Response('unavailable', { status: 502 }),
    async () => new Response(JSON.stringify({ ok: false }), { status: 200 }),
    async () => telegramResponse({ status: 'unknown' }),
    async () => {
      throw new Error(`request failed for bot${botToken}`)
    },
  ]

  for (const fetchImpl of fetchResults) {
    const adapter = createTelegramMembershipAdapter({
      botToken,
      groupId: '-1001234567890',
      fetchImpl,
    })
    await assert.rejects(adapter('42'), (error) => {
      assert.equal(error.message, 'Telegram getChatMember request failed.')
      assert.equal(error.message.includes(botToken), false)
      return true
    })
  }
})
