import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { normalizeWeeklyRow } from '../tools/weekly-standings.ts'

function readFixture(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
}

const weeklyInput = readFixture('../fixtures/weekly-input.json')
const contestants = readFixture('../fixtures/contestants.json').contestants
const week15 = readFixture('../fixtures/matchweek-15.json')
const seasonBoard = readFixture('../fixtures/season-checks.json')

function metadataFor(card) {
  return {
    schemaVersion: card.schemaVersion,
    cardId: card.cardId,
    revision: card.revision,
    competition: card.competition,
    season: card.season,
    matchweek: card.matchweek,
    title: card.title,
    summary: card.summary,
    metric: card.metric,
    scorePrecision: card.scorePrecision,
  }
}

function normalize(input = weeklyInput, card = week15, participation = {
  bielik: 'confirmed_no_picks',
}) {
  return normalizeWeeklyRow(
    input,
    contestants,
    card.matchweek,
    metadataFor(card),
    participation,
  )
}

test('week 15 maps to the supplied snapshot and diagnoses Kimi without publishing', () => {
  const result = normalize()

  assert.deepEqual(result.draft, week15)
  assert.equal(result.publishable, false)
  assert.deepEqual(
    result.diagnostics.map(({ code, contestantId }) => [code, contestantId]),
    [['missing_score', 'kimi']],
  )
  assert.deepEqual(result.diagnostics[0].sourceSlotIds, ['kimi'])
  assert.equal(
    result.draft.rankings.filter(({ id }) => id === 'chatgpt').length,
    1,
  )
  assert.equal(
    result.draft.rankings.find(({ id }) => id === 'chatgpt').variant,
    'Astra Max',
  )
})

test('equal Astra source slots collapse; conflicting values block the draft', () => {
  const conflicting = structuredClone(weeklyInput)
  const astraB = conflicting.columns.indexOf('chatgpt_astra_b')
  conflicting.rows['15'][astraB] = 74

  const result = normalize(conflicting)
  const conflict = result.diagnostics.find(
    ({ code }) => code === 'conflicting_scores',
  )

  assert.equal(result.publishable, false)
  assert.equal(conflict?.contestantId, 'chatgpt')
  assert.deepEqual(
    new Set(conflict?.sourceSlotIds),
    new Set(['chatgpt_astra_a', 'chatgpt_astra_b']),
  )
  assert.equal(
    result.draft.rankings.some(({ id }) => id === 'chatgpt'),
    false,
  )
})

test('a sole historical SOL value keeps its version identity', () => {
  const historical = structuredClone(weeklyInput)
  historical.rows['15'][historical.columns.indexOf('chatgpt_sol')] = 60
  historical.rows['15'][historical.columns.indexOf('chatgpt_astra_a')] = null
  historical.rows['15'][historical.columns.indexOf('chatgpt_astra_b')] = null

  const result = normalize(historical)
  const chatgpt = result.draft.rankings.find(({ id }) => id === 'chatgpt')

  assert.equal(chatgpt?.scorePct, 60)
  assert.equal(chatgpt?.variant, 'SOL')
})

test('missing scores, zero, pending matches and confirmed no-picks remain distinct', () => {
  const missing = normalize()
  assert.equal(
    missing.diagnostics.some(
      ({ code, contestantId }) =>
        code === 'missing_score' && contestantId === 'kimi',
    ),
    true,
  )
  assert.deepEqual(missing.draft.unranked.map(({ id, reason }) => [id, reason]), [
    ['bielik', 'no_picks'],
  ])

  const zeroInput = structuredClone(weeklyInput)
  zeroInput.rows['15'][zeroInput.columns.indexOf('kimi')] = 0
  const zero = normalize(zeroInput)
  const kimi = zero.draft.rankings.find(({ id }) => id === 'kimi')
  assert.equal(zero.publishable, true)
  assert.equal(kimi?.scorePct, 0)
  assert.equal(kimi?.rank, 9)

  const pending = normalize(weeklyInput, week15, {
    bielik: 'confirmed_no_picks',
    kimi: 'pending',
  })
  assert.equal(
    pending.diagnostics.some(
      ({ code, contestantId }) =>
        code === 'pending_match' && contestantId === 'kimi',
    ),
    true,
  )
  assert.equal(
    pending.diagnostics.some(
      ({ code, contestantId }) =>
        code === 'missing_score' && contestantId === 'kimi',
    ),
    false,
  )

  const noEligiblePicks = normalize(weeklyInput, week15, {
    bielik: 'confirmed_no_picks',
    kimi: 'no_eligible_picks',
  })
  assert.equal(noEligiblePicks.publishable, true)
  assert.deepEqual(
    noEligiblePicks.draft.unranked.map(({ id, reason }) => [id, reason]),
    [
      ['bielik', 'no_picks'],
      ['kimi', 'no_eligible_picks'],
    ],
  )
})

test('unmapped IDs appear in diagnostics and are not fabricated as contestants', () => {
  const withUnknownSlot = structuredClone(weeklyInput)
  withUnknownSlot.columns.push('unmapped_model_slot')
  withUnknownSlot.rows['15'].push(88)

  const result = normalize(withUnknownSlot)
  const diagnostic = result.diagnostics.find(
    ({ code }) => code === 'unmapped_source_id',
  )

  assert.equal(result.publishable, false)
  assert.equal(diagnostic?.sourceSlotId, 'unmapped_model_slot')
  assert.equal(
    result.draft.rankings.some(({ id }) => id === 'unmapped_model_slot'),
    false,
  )
})

test('row 14 provides an independent weekly comparison and ignores season-board values', () => {
  const week14 = {
    ...week15,
    cardId: 'pl_2026_27_mw14',
    matchweek: 14,
  }
  const baseline = normalize(weeklyInput, week14, {})
  const changedBoardInput = {
    ...structuredClone(weeklyInput),
    seasonBoard: structuredClone(seasonBoard),
  }
  changedBoardInput.seasonBoard.rows.forEach((row) => {
    row.seasonPct = 100 - row.seasonPct
    row.lastColumnPct = 100 - row.lastColumnPct
  })
  const changedBoard = normalize(changedBoardInput, week14, {})

  assert.equal(baseline.publishable, false)
  assert.deepEqual(changedBoard.draft.rankings, baseline.draft.rankings)
  assert.deepEqual(
    baseline.draft.rankings.map(({ id, rank, scorePct }) => [
      id,
      rank,
      scorePct,
    ]),
    [
      ['sakana', 1, 63],
      ['mistral', 1, 63],
      ['karol', 3, 60],
      ['chatgpt', 3, 60],
      ['gemini', 5, 43],
      ['deepseek', 6, 40],
      ['bielik', 6, 40],
      ['grok', 8, 38],
      ['qwen', 9, 25],
    ],
  )
})

test('unsupported units and malformed scores block publication', () => {
  const unsupported = structuredClone(weeklyInput)
  unsupported.unit = 'unspecified'
  assert.equal(normalize(unsupported).draft, null)
  assert.equal(normalize(unsupported).publishable, false)

  const malformed = structuredClone(weeklyInput)
  malformed.rows['15'][malformed.columns.indexOf('deepseek')] = 'ERR'
  const result = normalize(malformed)
  assert.equal(result.publishable, false)
  assert.equal(
    result.diagnostics.some(
      ({ code, sourceSlotId }) =>
        code === 'invalid_score' && sourceSlotId === 'deepseek',
    ),
    true,
  )
})
