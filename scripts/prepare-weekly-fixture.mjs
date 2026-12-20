import { readFileSync } from 'node:fs'
import { normalizeWeeklyRow } from '../tools/weekly-standings.ts'

function readJson(path) {
  return JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
}

const weeklyInput = readJson('../fixtures/weekly-input.json')
const contestants = readJson('../fixtures/contestants.json')
const week15 = readJson('../fixtures/matchweek-15.json')
const {
  schemaVersion,
  cardId,
  revision,
  competition,
  season,
  matchweek,
  title,
  summary,
  metric,
  scorePrecision,
} = week15

const result = normalizeWeeklyRow(
  weeklyInput,
  contestants.contestants,
  matchweek,
  {
    schemaVersion,
    cardId,
    revision,
    competition,
    season,
    matchweek,
    title,
    summary,
    metric,
    scorePrecision,
  },
  { bielik: 'confirmed_no_picks' },
)

process.stdout.write(
  `${JSON.stringify(
    {
      cardId,
      publishable: result.publishable,
      standings: result.draft
        ? {
            rankings: result.draft.rankings,
            unranked: result.draft.unranked,
          }
        : null,
      diagnostics: result.diagnostics,
    },
    null,
    2,
  )}\n`,
)

if (!result.publishable) process.exitCode = 1
