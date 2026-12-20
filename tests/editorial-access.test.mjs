import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createEditorialHandler } from '../server/editorial-access.ts'
import {
  EditorialApprovalWorkflow,
  MemoryEditionStore,
} from '../tools/editorial-approval.ts'

const card = JSON.parse(
  readFileSync(new URL('../fixtures/matchweek-15.json', import.meta.url)),
)
const cardPath = `/api/editorial/cards/${card.cardId}`
const initDataHeader = 'X-Telegram-Init-Data'

function setup() {
  const calls = []
  const failures = []
  const store = new MemoryEditionStore([card])
  const workflow = new EditorialApprovalWorkflow(
    store,
    'https://t.me/example_bot/card?startapp={cardId}',
  )
  const handler = createEditorialHandler({
    verifyInitData: async (value) => {
      calls.push(['verify', value])
      if (value === 'owner') return { userId: '42' }
      if (value === 'member') return { userId: '99' }
      return null
    },
    ownerId: '42',
    workflow,
    reportOperationalFailure: (operation) => failures.push(operation),
  })
  return { calls, failures, handler, store, workflow }
}

function makeRequest(path, options = {}) {
  const headers = { ...options.headers }
  if (options.token) headers[initDataHeader] = options.token
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  return new Request(`https://cards.example${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
}

test('requires a separately allowlisted Telegram owner, not group membership', async () => {
  const { calls, handler } = setup()

  const missing = await handler(makeRequest(cardPath))
  const invalid = await handler(
    makeRequest(cardPath, { token: 'invalid' }),
  )
  const groupMember = await handler(
    makeRequest(cardPath, { token: 'member' }),
  )

  assert.equal(missing.status, 401)
  assert.equal(invalid.status, 401)
  assert.equal(groupMember.status, 403)
  assert.deepEqual(calls, [
    ['verify', 'invalid'],
    ['verify', 'member'],
  ])
})

test('fails closed on verifier failures or malformed Telegram identities', async () => {
  const cases = [
    {
      verify: async () => {
        throw new Error('private verifier details')
      },
      operation: 'verify_owner_init_data',
    },
    {
      verify: async () => ({ userId: 'not-numeric' }),
      operation: 'validate_owner_identity',
    },
  ]
  for (const scenario of cases) {
    const failures = []
    const handler = createEditorialHandler({
      verifyInitData: scenario.verify,
      ownerId: '42',
      workflow: new EditorialApprovalWorkflow(
        new MemoryEditionStore([card]),
        'https://t.me/example_bot/card?startapp={cardId}',
      ),
      reportOperationalFailure: (operation) => failures.push(operation),
    })
    const response = await handler(
      makeRequest(cardPath, { token: 'owner' }),
    )
    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), {
      error: 'editorial_unavailable',
    })
    assert.deepEqual(failures, [scenario.operation])
  }
})

test('stages, previews, invalidates and approves only the exact saved revision', async () => {
  const { handler, store } = setup()

  const initial = await handler(makeRequest(cardPath, { token: 'owner' }))
  assert.equal(initial.status, 200)
  assert.deepEqual(await initial.json(), {
    current: card,
    draft: null,
    revisions: [1],
  })
  assert.equal(initial.headers.get('Cache-Control'), 'no-store, private')

  const firstDraft = await handler(
    makeRequest(`/api/editorial/drafts/${card.cardId}`, {
      method: 'PUT',
      token: 'owner',
      body: { ...card, summary: 'Synthetic first draft.' },
    }),
  )
  assert.equal(firstDraft.status, 200)
  assert.equal((await firstDraft.json()).draft.revision, 2)

  const previewResponse = await handler(
    makeRequest(`/api/editorial/drafts/${card.cardId}/preview`, {
      method: 'POST',
      token: 'owner',
    }),
  )
  const preview = await previewResponse.json()
  assert.equal(preview.snapshot.summary, 'Synthetic first draft.')

  await handler(
    makeRequest(`/api/editorial/drafts/${card.cardId}`, {
      method: 'PUT',
      token: 'owner',
      body: { ...card, summary: 'Synthetic changed draft.' },
    }),
  )
  const staleApproval = await handler(
    makeRequest(`/api/editorial/drafts/${card.cardId}/approve`, {
      method: 'POST',
      token: 'owner',
      body: { previewId: preview.previewId },
    }),
  )
  assert.equal(staleApproval.status, 409)
  assert.deepEqual(store.read(card.cardId), card)

  const currentPreviewResponse = await handler(
    makeRequest(`/api/editorial/drafts/${card.cardId}/preview`, {
      method: 'POST',
      token: 'owner',
    }),
  )
  const currentPreview = await currentPreviewResponse.json()
  const approved = await handler(
    makeRequest(`/api/editorial/drafts/${card.cardId}/approve`, {
      method: 'POST',
      token: 'owner',
      body: { previewId: currentPreview.previewId },
    }),
  )
  const result = await approved.json()

  assert.equal(approved.status, 200)
  assert.equal(result.snapshot.summary, 'Synthetic changed draft.')
  assert.equal(result.snapshot.revision, 2)
  assert.equal(
    result.shareLink,
    `https://t.me/example_bot/card?startapp=${card.cardId}`,
  )
  assert.deepEqual(store.listRevisions(card.cardId), [1, 2])
})

test('restores a retained revision as a draft that still needs a new preview', async () => {
  const { handler, workflow } = setup()
  workflow.stageDraft({ ...card, title: 'Synthetic correction.' })
  const preview = workflow.createPreview(card.cardId)
  workflow.approve(card.cardId, preview.previewId)

  const restored = await handler(
    makeRequest(`/api/editorial/drafts/${card.cardId}/restore`, {
      method: 'POST',
      token: 'owner',
      body: { revision: 1 },
    }),
  )
  const result = await restored.json()
  assert.equal(restored.status, 200)
  assert.equal(result.draft.revision, 3)
  assert.equal(result.draft.title, card.title)
  assert.equal(workflow.readCurrent(card.cardId).title, 'Synthetic correction.')
})

test('rejects invalid IDs, methods and bodies without exposing operational details', async () => {
  const { failures, handler } = setup()
  const invalidId = await handler(
    makeRequest('/api/editorial/cards/not-a-card', { token: 'owner' }),
  )
  const wrongMethod = await handler(
    makeRequest(cardPath, { method: 'POST', token: 'owner' }),
  )
  const invalidBody = await handler(
    makeRequest(`/api/editorial/drafts/${card.cardId}`, {
      method: 'PUT',
      token: 'owner',
      body: { ...card, cardId: 'pl_2025_26_mw15' },
    }),
  )

  assert.equal(invalidId.status, 400)
  assert.equal(wrongMethod.status, 405)
  assert.equal(wrongMethod.headers.get('Allow'), 'GET')
  assert.equal(invalidBody.status, 400)
  assert.deepEqual(failures, [])
})
