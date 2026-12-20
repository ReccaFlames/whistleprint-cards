import assert from 'node:assert/strict'
import test from 'node:test'
import { isValidCardId, resolveCardRoute } from '../src/card-routing.ts'

const week15Id = 'pl_2026_27_mw15'

test('browser card IDs resolve to a Premier League card', () => {
  assert.deepEqual(resolveCardRoute(`?card=${week15Id}`), {
    status: 'ready',
    cardId: week15Id,
    source: 'browser',
  })
})

test('Telegram query and SDK start parameters are routing hints', () => {
  assert.deepEqual(
    resolveCardRoute(
      `?card=${week15Id}&tgWebAppStartParam=${week15Id}`,
      week15Id,
    ),
    {
      status: 'ready',
      cardId: week15Id,
      source: 'telegram',
    },
  )
})

test('missing, malformed and duplicated route IDs are rejected', () => {
  assert.deepEqual(resolveCardRoute(''), {
    status: 'error',
    reason: 'missing',
  })
  assert.deepEqual(resolveCardRoute('?card=not-a-card'), {
    status: 'error',
    reason: 'invalid',
  })
  assert.deepEqual(resolveCardRoute(`?card=${week15Id}&card=${week15Id}`), {
    status: 'error',
    reason: 'invalid',
  })
})

test('conflicting browser and Telegram IDs are rejected', () => {
  assert.deepEqual(
    resolveCardRoute(
      '?card=pl_2026_27_mw15&tgWebAppStartParam=pl_2025_26_mw15',
    ),
    {
      status: 'error',
      reason: 'conflict',
    },
  )
  assert.deepEqual(
    resolveCardRoute(`?card=${week15Id}`, 'pl_2025_26_mw15'),
    {
      status: 'error',
      reason: 'conflict',
    },
  )
})

test('only consecutive Premier League seasons and valid matchweeks are accepted', () => {
  assert.equal(isValidCardId('pl_1992_93_mw1'), true)
  assert.equal(isValidCardId('pl_2026_27_mw38'), true)
  assert.equal(isValidCardId('pl_2026_28_mw15'), false)
  assert.equal(isValidCardId('zz_2026_27_mw15'), false)
  assert.equal(isValidCardId('pl_2026_27_mw0'), false)
  assert.equal(isValidCardId('pl_2026_27_mw39'), false)
})
