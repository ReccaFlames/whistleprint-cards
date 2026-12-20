import { parseCardId } from './card-routing.ts'

export type RankedEntry = {
  id: string
  name: string
  mascotId: string
  kind: 'human' | 'model'
  rank: number
  scorePct: number
  variant?: string
  correct?: number
  eligible?: number
}

export type UnrankedEntry = {
  id: string
  name: string
  mascotId: string
  kind: 'human' | 'model'
  variant?: string
  rank: null
  scorePct: null
  reason: 'no_picks' | 'no_eligible_picks'
}

export type CardSnapshot = {
  schemaVersion: 1
  cardId: string
  revision: number
  competition: string
  season: string
  matchweek: number
  title: string
  summary: string
  metric: 'hit_rate'
  scorePrecision: 'displayed_whole_percent' | 'underlying_rate'
  rankings: RankedEntry[]
  unranked: UnrankedEntry[]
}

export type CardValidation =
  | { ok: true; card: CardSnapshot }
  | { ok: false; errors: string[] }

export type RankingPresentation =
  | { mode: 'empty' }
  | {
      mode: 'podium'
      slots: [RankedEntry | null, RankedEntry | null, RankedEntry | null]
      remaining: RankedEntry[]
    }
  | {
      mode: 'medal-list'
      medalists: RankedEntry[]
      remaining: RankedEntry[]
    }

const cardProperties = [
  'schemaVersion',
  'cardId',
  'revision',
  'competition',
  'season',
  'matchweek',
  'title',
  'summary',
  'metric',
  'scorePrecision',
  'rankings',
  'unranked',
]

const rankedProperties = [
  'id',
  'name',
  'mascotId',
  'kind',
  'rank',
  'scorePct',
  'variant',
  'correct',
  'eligible',
]

const unrankedProperties = [
  'id',
  'name',
  'mascotId',
  'kind',
  'variant',
  'rank',
  'scorePct',
  'reason',
]

const knownMascots = new Set([
  'bielik',
  'chatgpt',
  'deepseek',
  'gemini',
  'grok',
  'karol',
  'kimi',
  'mistral',
  'qwen',
  'sakana',
])
const maxPodiumLabelLength = 20

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasOnlyProperties(
  value: Record<string, unknown>,
  properties: string[],
): boolean {
  return Object.keys(value).every((property) => properties.includes(property))
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9_]{0,62}$/.test(value)
}

function isKind(value: unknown): value is 'human' | 'model' {
  return value === 'human' || value === 'model'
}

function isScore(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 100
  )
}

function isOptionalString(value: unknown): value is string | undefined {
  return value === undefined || isNonEmptyString(value)
}

function isRankedEntry(value: unknown): value is RankedEntry {
  if (!isRecord(value) || !hasOnlyProperties(value, rankedProperties)) {
    return false
  }

  const hasCorrect = value.correct !== undefined
  const hasEligible = value.eligible !== undefined
  const hasValidCounts =
    !hasCorrect && !hasEligible
      ? true
      : typeof value.correct === 'number' &&
        Number.isInteger(value.correct) &&
        value.correct >= 0 &&
        typeof value.eligible === 'number' &&
        Number.isInteger(value.eligible) &&
        value.eligible >= 1 &&
        value.correct <= value.eligible

  return (
    isId(value.id) &&
    isNonEmptyString(value.name) &&
    isId(value.mascotId) &&
    isKind(value.kind) &&
    (value.id !== 'karol' || value.kind === 'human') &&
    (value.id !== 'chatgpt' || value.kind === 'model') &&
    typeof value.rank === 'number' &&
    Number.isInteger(value.rank) &&
    value.rank >= 1 &&
    isScore(value.scorePct) &&
    isOptionalString(value.variant) &&
    hasValidCounts
  )
}

function isUnrankedEntry(value: unknown): value is UnrankedEntry {
  if (!isRecord(value) || !hasOnlyProperties(value, unrankedProperties)) {
    return false
  }

  return (
    isId(value.id) &&
    isNonEmptyString(value.name) &&
    isId(value.mascotId) &&
    isKind(value.kind) &&
    (value.id !== 'karol' || value.kind === 'human') &&
    (value.id !== 'chatgpt' || value.kind === 'model') &&
    isOptionalString(value.variant) &&
    value.rank === null &&
    value.scorePct === null &&
    (value.reason === 'no_picks' || value.reason === 'no_eligible_picks')
  )
}

function isValidRankSequence(rankings: RankedEntry[]): boolean {
  let index = 0
  let expectedRank = 1

  while (index < rankings.length) {
    const rank = rankings[index]?.rank
    if (rank !== expectedRank) return false

    let nextGroup = index + 1
    while (rankings[nextGroup]?.rank === rank) nextGroup += 1

    expectedRank += nextGroup - index
    index = nextGroup
  }

  return true
}

function isValidIdentitySet(
  rankings: RankedEntry[],
  unranked: UnrankedEntry[],
): boolean {
  const ids = new Set<string>()
  for (const entry of [...rankings, ...unranked]) {
    if (ids.has(entry.id)) return false
    ids.add(entry.id)
  }
  return true
}

export function validateCard(value: unknown): CardValidation {
  if (!isRecord(value)) {
    return { ok: false, errors: ['Card data must be an object.'] }
  }

  const errors: string[] = []
  const cardIdParts = parseCardId(value.cardId)
  if (!hasOnlyProperties(value, cardProperties)) {
    errors.push('Card data contains unsupported properties.')
  }
  if (value.schemaVersion !== 1) errors.push('Unsupported schema version.')
  if (!cardIdParts) {
    errors.push('Card ID is invalid.')
  } else if (
    value.season !== cardIdParts.season ||
    value.matchweek !== cardIdParts.matchweek
  ) {
    errors.push('Card metadata does not match the card ID.')
  }
  if (
    typeof value.revision !== 'number' ||
    !Number.isInteger(value.revision) ||
    value.revision < 1
  ) {
    errors.push('Card revision must be a positive integer.')
  }
  if (!isNonEmptyString(value.competition)) {
    errors.push('Competition is required.')
  }
  if (
    typeof value.season !== 'string' ||
    !/^[0-9]{4}\/[0-9]{2}$/.test(value.season)
  ) {
    errors.push('Season is invalid.')
  }
  if (
    typeof value.matchweek !== 'number' ||
    !Number.isInteger(value.matchweek) ||
    value.matchweek < 1
  ) {
    errors.push('Matchweek must be a positive integer.')
  }
  if (!isNonEmptyString(value.title)) errors.push('Title is required.')
  if (!isNonEmptyString(value.summary)) errors.push('Summary is required.')
  if (value.metric !== 'hit_rate') errors.push('Metric is unsupported.')
  if (
    value.scorePrecision !== 'displayed_whole_percent' &&
    value.scorePrecision !== 'underlying_rate'
  ) {
    errors.push('Score precision is unsupported.')
  }

  const rankings = Array.isArray(value.rankings)
    ? value.rankings.filter(isRankedEntry)
    : []
  if (!Array.isArray(value.rankings)) {
    errors.push('Rankings must be an array.')
  } else if (rankings.length !== value.rankings.length) {
    errors.push('A ranked entry is invalid.')
  } else if (!isValidRankSequence(rankings)) {
    errors.push('Ranks must follow the explicit competition-rank sequence.')
  }

  const unranked = Array.isArray(value.unranked)
    ? value.unranked.filter(isUnrankedEntry)
    : []
  if (!Array.isArray(value.unranked)) {
    errors.push('Unranked entries must be an array.')
  } else if (unranked.length !== value.unranked.length) {
    errors.push('An unranked entry is invalid.')
  }

  if (
    Array.isArray(value.rankings) &&
    Array.isArray(value.unranked) &&
    rankings.length === value.rankings.length &&
    unranked.length === value.unranked.length &&
    !isValidIdentitySet(rankings, unranked)
  ) {
    errors.push('Contestant IDs must be unique across the card.')
  }

  if (errors.length > 0) return { ok: false, errors }

  return { ok: true, card: value as CardSnapshot }
}

export function buildRankingPresentation(
  rankings: RankedEntry[],
): RankingPresentation {
  if (rankings.length === 0) return { mode: 'empty' }

  const medalists = rankings.filter((entry) => entry.rank <= 3)
  const remaining = rankings.filter((entry) => entry.rank > 3)

  const crowdedNames = medalists.some(
    (entry) =>
      entry.name.length +
        (entry.variant ? entry.variant.length + 3 : 0) +
        (entry.kind === 'human' ? 11 : 0) >
      maxPodiumLabelLength,
  )

  if (medalists.length > 3 || crowdedNames) {
    return { mode: 'medal-list', medalists, remaining }
  }

  const firstPlace = medalists.filter((entry) => entry.rank === 1)
  const secondPlace = medalists.filter((entry) => entry.rank === 2)
  const thirdPlace = medalists.filter((entry) => entry.rank === 3)
  const slots: [
    RankedEntry | null,
    RankedEntry | null,
    RankedEntry | null,
  ] = [null, null, null]

  if (firstPlace.length > 1) {
    slots[0] = firstPlace[0] ?? null
    slots[1] = firstPlace[1] ?? null
    slots[2] = thirdPlace[0] ?? firstPlace[2] ?? null
  } else {
    slots[1] = firstPlace[0] ?? null
    if (secondPlace.length === 1) {
      slots[0] = secondPlace[0] ?? null
    } else if (secondPlace.length === 2) {
      slots[0] = secondPlace[0] ?? null
      slots[2] = secondPlace[1] ?? null
    }
    if (thirdPlace.length === 1) slots[2] = thirdPlace[0] ?? null
  }

  return { mode: 'podium', slots, remaining }
}

export function mascotAssetPath(mascotId: string): string {
  const safeMascotId = knownMascots.has(mascotId) ? mascotId : 'default'
  return `/assets/mascots/${safeMascotId}.svg`
}
