import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  buildRankingPresentation,
  mascotAssetPath,
  validateCard,
} from '../src/card-model.ts'

const week15 = JSON.parse(
  readFileSync(new URL('../fixtures/matchweek-15.json', import.meta.url)),
)
const cases = JSON.parse(
  readFileSync(new URL('../fixtures/ranking-cases.json', import.meta.url)),
)

function caseByName(name) {
  const found = cases.find((example) => example.case === name)
  assert.ok(found, `Missing ranking case: ${name}`)
  return found
}

function contestantsFor(example) {
  return example.ranks.map((rank, index) => ({
    id: `entrant_${index + 1}`,
    name: `Entrant ${index + 1}`,
    mascotId: 'newcomer',
    kind: 'model',
    rank,
    scorePct: example.scorePct[index],
  }))
}

function validResult(value) {
  const result = validateCard(value)
  assert.equal(result.ok, true, result.ok ? '' : result.errors.join(' '))
  return result.card
}

test('week 15 keeps both second-place contestants and every ranked ID once', () => {
  const card = validResult(week15)
  const presentation = buildRankingPresentation(card.rankings)
  const caseData = caseByName('Week 15')

  assert.equal(presentation.mode, 'podium')
  assert.deepEqual(
    presentation.slots.map((entry) => entry?.rank),
    caseData.expectedVisualPlaces,
  )
  assert.deepEqual(
    presentation.remaining.map((entry) => entry.rank),
    [4, 5, 6, 6, 8],
  )
  assert.equal(
    new Set([
      ...presentation.slots.filter(Boolean).map((entry) => entry.id),
      ...presentation.remaining.map((entry) => entry.id),
    ]).size,
    card.rankings.length,
  )
  assert.equal(card.unranked[0]?.id, 'bielik')
  assert.equal(card.rankings.find((entry) => entry.id === 'karol')?.kind, 'human')
  assert.equal(
    card.rankings.filter((entry) => entry.id === 'chatgpt').length,
    1,
  )
  assert.equal(
    card.rankings.find((entry) => entry.id === 'chatgpt')?.variant,
    'Astra Max',
  )
})

test('two first-place contestants keep gold and the next rank is third', () => {
  const tiedFirst = caseByName('Tied first')
  const card = validResult({
    ...week15,
    rankings: contestantsFor(tiedFirst),
    unranked: [],
  })
  const presentation = buildRankingPresentation(card.rankings)

  assert.equal(presentation.mode, 'podium')
  assert.deepEqual(
    presentation.slots.map((entry) => entry?.rank),
    tiedFirst.ranks.slice(0, 3),
  )
  assert.deepEqual(presentation.remaining.map((entry) => entry.rank), [4])
})

test('a tie for third uses a medal list without dropping either bronze recipient', () => {
  const tiedThird = caseByName('Two bronze recipients')
  const card = validResult({
    ...week15,
    rankings: contestantsFor(tiedThird),
    unranked: [],
  })
  const presentation = buildRankingPresentation(card.rankings)

  assert.equal(presentation.mode, 'medal-list')
  assert.deepEqual(
    presentation.medalists.map((entry) => entry.rank),
    [1, 2, 3, 3],
  )
  assert.deepEqual(presentation.remaining.map((entry) => entry.rank), [5])
  assert.equal(
    new Set([
      ...presentation.medalists.map((entry) => entry.id),
      ...presentation.remaining.map((entry) => entry.id),
    ]).size,
    card.rankings.length,
  )
})

test('long medalist names use a readable medal list', () => {
  const rankings = contestantsFor({
    ranks: [1, 2, 3],
    scorePct: [100, 80, 70],
  })
  rankings[1].name = 'A contestant with a very long name'
  const card = validResult({ ...week15, rankings, unranked: [] })
  const presentation = buildRankingPresentation(card.rankings)

  assert.equal(presentation.mode, 'medal-list')
  assert.equal(presentation.medalists[1]?.name, rankings[1].name)
})

test('a scored zero remains ranked and an empty round remains distinct', () => {
  const zeroCase = caseByName('Zero is a score')
  const zeroCard = validResult({
    ...week15,
    rankings: contestantsFor(zeroCase),
    unranked: [],
  })
  assert.equal(zeroCard.rankings[2]?.scorePct, 0)
  assert.equal(buildRankingPresentation(zeroCard.rankings).mode, 'podium')

  const emptyCase = caseByName('No settled entries')
  const emptyCard = validResult({
    ...week15,
    rankings: [],
    unranked: [week15.unranked[0]],
  })
  assert.deepEqual(emptyCase.scorePct, [])
  assert.equal(buildRankingPresentation(emptyCard.rankings).mode, 'empty')
  assert.deepEqual(
    emptyCard.unranked.map((entry) => entry.id),
    ['bielik'],
  )
})

test('explicit ranks are preserved when displayed scores are equal', () => {
  const rankings = contestantsFor({
    ranks: [1, 2, 3],
    scorePct: [56, 56, 50],
  })
  const card = validResult({ ...week15, rankings, unranked: [] })
  const presentation = buildRankingPresentation(card.rankings)

  assert.equal(presentation.mode, 'podium')
  assert.deepEqual(
    presentation.slots.map((entry) => entry?.rank),
    [2, 1, 3],
  )
  assert.deepEqual(
    presentation.slots.map((entry) => entry?.scorePct),
    [56, 56, 50],
  )
})

test('invalid IDs, rank sequences and a non-human Karol are rejected', () => {
  const mismatchedWeek = structuredClone(week15)
  mismatchedWeek.matchweek = 14
  assert.equal(validateCard(mismatchedWeek).ok, false)

  const mismatchedSeason = structuredClone(week15)
  mismatchedSeason.season = '2025/26'
  assert.equal(validateCard(mismatchedSeason).ok, false)

  const duplicate = structuredClone(week15)
  duplicate.unranked[0].id = 'karol'
  assert.equal(validateCard(duplicate).ok, false)

  const brokenSequence = structuredClone(week15)
  brokenSequence.rankings[3].rank = 5
  assert.equal(validateCard(brokenSequence).ok, false)

  const wrongKind = structuredClone(week15)
  wrongKind.rankings[1].kind = 'model'
  assert.equal(validateCard(wrongKind).ok, false)

  const invalidScore = structuredClone(week15)
  invalidScore.rankings[0].scorePct = 101
  assert.equal(validateCard(invalidScore).ok, false)

  const rankedSkip = structuredClone(week15)
  rankedSkip.unranked[0].scorePct = 0
  assert.equal(validateCard(rankedSkip).ok, false)
})

test('unknown mascot IDs resolve to the default football', () => {
  assert.equal(
    mascotAssetPath(caseByName('Unknown mascot').mascotId),
    '/assets/mascots/default.svg',
  )
  assert.equal(
    mascotAssetPath('deepseek'),
    '/assets/mascots/deepseek.svg',
  )
})

test('card titles and winner mascots remain data-driven', () => {
  const customCard = structuredClone(week15)
  customCard.title = 'Different title'
  customCard.rankings[0].mascotId = 'gemini'

  const card = validResult(customCard)
  const winner = card.rankings.find((entry) => entry.rank === 1)

  assert.equal(card.title, 'Different title')
  assert.equal(winner?.mascotId, 'gemini')
  assert.equal(mascotAssetPath(winner.mascotId), '/assets/mascots/gemini.svg')
})
