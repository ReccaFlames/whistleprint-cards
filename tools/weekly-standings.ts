import {
  validateCard,
  type CardSnapshot,
  type RankedEntry,
  type UnrankedEntry,
} from '../src/card-model.ts'

export type CardMetadata = Omit<CardSnapshot, 'rankings' | 'unranked'>

export type ParticipationStatus =
  | 'pending'
  | 'confirmed_no_picks'
  | 'no_eligible_picks'

export type WeeklyDiagnosticCode =
  | 'invalid_weekly_input'
  | 'unsupported_unit'
  | 'weekly_scope_mismatch'
  | 'invalid_row'
  | 'invalid_roster'
  | 'duplicate_source_mapping'
  | 'unmapped_source_id'
  | 'missing_source_id'
  | 'invalid_score'
  | 'conflicting_scores'
  | 'conflicting_versions'
  | 'unknown_participation_id'
  | 'unknown_participation_status'
  | 'missing_score'
  | 'pending_match'
  | 'status_score_conflict'
  | 'invalid_candidate_card'

export type WeeklyDiagnostic = {
  code: WeeklyDiagnosticCode
  severity: 'error'
  message: string
  contestantId?: string
  sourceSlotId?: string
  sourceSlotIds?: string[]
}

export type WeeklyNormalizationResult = {
  draft: CardSnapshot | null
  publishable: boolean
  diagnostics: WeeklyDiagnostic[]
}

type VersionGroup = {
  name?: string
  slots: string[]
}

type Contestant = {
  id: string
  name: string
  mascotId: string
  kind: 'human' | 'model'
  groups: VersionGroup[]
}

type DiagnosticContext = Pick<
  WeeklyDiagnostic,
  'contestantId' | 'sourceSlotId' | 'sourceSlotIds'
>

const validParticipationStatuses = new Set<ParticipationStatus>([
  'pending',
  'confirmed_no_picks',
  'no_eligible_picks',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStableId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z][a-z0-9_]{0,62}$/.test(value)
}

function parseContestants(
  value: unknown,
  report: (
    code: WeeklyDiagnosticCode,
    message: string,
    context?: DiagnosticContext,
  ) => void,
): Contestant[] | null {
  if (!Array.isArray(value)) {
    report('invalid_roster', 'Contestants must be an array.')
    return null
  }

  const contestants: Contestant[] = []
  const ids = new Set<string>()

  for (const item of value) {
    if (!isRecord(item)) {
      report('invalid_roster', 'A contestant record is invalid.')
      return null
    }

    const contestantId = isStableId(item.id) ? item.id : undefined
    if (
      !contestantId ||
      typeof item.name !== 'string' ||
      item.name.trim().length === 0 ||
      !isStableId(item.mascotId) ||
      (item.kind !== 'human' && item.kind !== 'model')
    ) {
      report('invalid_roster', 'A contestant identity is invalid.', {
        contestantId,
      })
      return null
    }
    if (ids.has(contestantId)) {
      report('invalid_roster', 'Contestant IDs must be unique.', {
        contestantId,
      })
      return null
    }
    ids.add(contestantId)

    let groups: VersionGroup[]
    if (item.versions !== undefined) {
      if (!Array.isArray(item.versions) || item.versions.length === 0) {
        report('invalid_roster', 'Contestant versions are invalid.', {
          contestantId,
        })
        return null
      }

      groups = []
      for (const version of item.versions) {
        if (
          !isRecord(version) ||
          typeof version.name !== 'string' ||
          version.name.trim().length === 0 ||
          (version.status !== 'historical' && version.status !== 'current') ||
          !Array.isArray(version.slots) ||
          version.slots.length === 0 ||
          !version.slots.every(isStableId)
        ) {
          report('invalid_roster', 'A contestant version is invalid.', {
            contestantId,
          })
          return null
        }
        groups.push({ name: version.name, slots: version.slots })
      }
    } else {
      if (
        !Array.isArray(item.slots) ||
        item.slots.length === 0 ||
        !item.slots.every(isStableId)
      ) {
        report('invalid_roster', 'Contestant source slots are invalid.', {
          contestantId,
        })
        return null
      }
      groups = [{ slots: item.slots }]
    }

    contestants.push({
      id: contestantId,
      name: item.name,
      mascotId: item.mascotId,
      kind: item.kind,
      groups,
    })
  }

  return contestants
}

export function normalizeWeeklyRow(
  weeklyInput: unknown,
  rosterInput: unknown,
  matchweek: number,
  metadata: CardMetadata,
  participationByContestant: Record<string, ParticipationStatus> = {},
): WeeklyNormalizationResult {
  const diagnostics: WeeklyDiagnostic[] = []
  const report = (
    code: WeeklyDiagnosticCode,
    message: string,
    context: DiagnosticContext = {},
  ) => diagnostics.push({ code, severity: 'error', message, ...context })
  const fail = (): WeeklyNormalizationResult => ({
    draft: null,
    publishable: false,
    diagnostics,
  })

  if (!isRecord(weeklyInput)) {
    report('invalid_weekly_input', 'Weekly input must be an object.')
    return fail()
  }
  if (weeklyInput.unit !== 'percentage_points') {
    report(
      'unsupported_unit',
      'Only explicitly declared percentage-point values are supported.',
    )
    return fail()
  }
  if (
    !Number.isInteger(matchweek) ||
    matchweek < 1 ||
    metadata.matchweek !== matchweek ||
    weeklyInput.season !== metadata.season ||
    weeklyInput.competition !== metadata.competition
  ) {
    report(
      'weekly_scope_mismatch',
      'Weekly input, row and card metadata must describe the same scope.',
    )
    return fail()
  }
  if (
    !Array.isArray(weeklyInput.columns) ||
    !weeklyInput.columns.every(isStableId) ||
    !isRecord(weeklyInput.rows) ||
    !Array.isArray(weeklyInput.rows[String(matchweek)])
  ) {
    report('invalid_row', 'The selected weekly row or column list is invalid.')
    return fail()
  }

  const columns = weeklyInput.columns
  const row = weeklyInput.rows[String(matchweek)] as unknown[]
  if (columns.length !== row.length) {
    report('invalid_row', 'Weekly row length does not match its columns.')
    return fail()
  }
  if (new Set(columns).size !== columns.length) {
    report('invalid_row', 'Weekly source IDs must be unique.')
    return fail()
  }

  const contestants = parseContestants(rosterInput, report)
  if (!contestants) return fail()

  const sourceOwner = new Map<string, string>()
  for (const contestant of contestants) {
    for (const group of contestant.groups) {
      for (const sourceSlotId of group.slots) {
        const existingOwner = sourceOwner.get(sourceSlotId)
        if (existingOwner) {
          report(
            'duplicate_source_mapping',
            'A source ID maps to more than one contestant or version.',
            {
              contestantId: contestant.id,
              sourceSlotId,
            },
          )
        } else {
          sourceOwner.set(sourceSlotId, contestant.id)
        }
      }
    }
  }
  if (diagnostics.some(({ code }) => code === 'duplicate_source_mapping')) {
    return fail()
  }

  const columnIndex = new Map(columns.map((sourceSlotId, index) => [sourceSlotId, index]))
  for (const sourceSlotId of columns) {
    if (!sourceOwner.has(sourceSlotId)) {
      report(
        'unmapped_source_id',
        'Weekly source ID has no contestant mapping.',
        { sourceSlotId },
      )
    }
  }
  for (const sourceSlotId of sourceOwner.keys()) {
    if (!columnIndex.has(sourceSlotId)) {
      report(
        'missing_source_id',
        'A configured contestant source ID is absent from the weekly input.',
        { sourceSlotId, contestantId: sourceOwner.get(sourceSlotId) },
      )
    }
  }

  const cells = new Map<string, number | null>()
  const invalidCells = new Set<string>()
  columns.forEach((sourceSlotId, index) => {
    const value = row[index]
    if (value === null) {
      cells.set(sourceSlotId, null)
    } else if (
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= 0 &&
      value <= 100
    ) {
      cells.set(sourceSlotId, value)
    } else {
      invalidCells.add(sourceSlotId)
      report('invalid_score', 'Score must be a finite percentage from 0 to 100.', {
        sourceSlotId,
        contestantId: sourceOwner.get(sourceSlotId),
      })
    }
  })

  if (!isRecord(participationByContestant)) {
    report(
      'invalid_weekly_input',
      'Participation statuses must be keyed by contestant ID.',
    )
    return fail()
  }

  const contestantIds = new Set(contestants.map(({ id }) => id))
  const invalidStatusIds = new Set<string>()
  for (const [contestantId, status] of Object.entries(participationByContestant)) {
    if (!contestantIds.has(contestantId)) {
      report(
        'unknown_participation_id',
        'Participation status refers to an unknown contestant.',
        { contestantId },
      )
      continue
    }
    if (!validParticipationStatuses.has(status)) {
      invalidStatusIds.add(contestantId)
      report(
        'unknown_participation_status',
        'Participation status is not recognized.',
        { contestantId },
      )
    }
  }

  const resolveGroupScore = (
    contestantId: string,
    sourceSlotIds: string[],
  ): { score: number | undefined; invalid: boolean } => {
    const invalid = sourceSlotIds.some((sourceSlotId) =>
      invalidCells.has(sourceSlotId),
    )
    if (invalid) return { score: undefined, invalid: true }

    const scoredSlots = sourceSlotIds
      .filter((sourceSlotId) => columnIndex.has(sourceSlotId))
      .filter((sourceSlotId) => typeof cells.get(sourceSlotId) === 'number')
    const scores = scoredSlots.map((sourceSlotId) => cells.get(sourceSlotId))
    if (scores.length === 0) return { score: undefined, invalid: false }

    const score = scores[0]
    if (typeof score !== 'number') return { score: undefined, invalid: false }
    if (scores.some((value) => value !== score)) {
      report(
        'conflicting_scores',
        'Mapped source slots contain different scores.',
        { contestantId, sourceSlotIds: scoredSlots },
      )
      return { score: undefined, invalid: true }
    }
    return { score, invalid: false }
  }

  const ranked: Array<{
    order: number
    entry: Omit<RankedEntry, 'rank'>
    score: number
  }> = []
  const unranked: UnrankedEntry[] = []

  contestants.forEach((contestant, order) => {
    if (invalidStatusIds.has(contestant.id)) return

    const resolvedGroups = contestant.groups.map((group) => ({
      group,
      ...resolveGroupScore(contestant.id, group.slots),
    }))
    if (resolvedGroups.some(({ invalid }) => invalid)) return

    const scoredGroups = resolvedGroups.filter(
      ({ score }) => score !== undefined,
    )
    if (scoredGroups.length > 1) {
      report(
        'conflicting_versions',
        'More than one contestant version has a score for this row.',
        {
          contestantId: contestant.id,
          sourceSlotIds: scoredGroups.flatMap(({ group }) => group.slots),
        },
      )
      return
    }

    const selected = scoredGroups[0]
    const score = selected?.score
    const status = participationByContestant[contestant.id]

    if (status === 'pending') {
      report(
        score === undefined ? 'pending_match' : 'status_score_conflict',
        score === undefined
          ? 'A match is pending; the contestant cannot be ranked yet.'
          : 'A pending contestant also has a score.',
        {
          contestantId: contestant.id,
          sourceSlotIds: contestant.groups.flatMap(({ slots }) => slots),
        },
      )
      return
    }

    if (status === 'confirmed_no_picks' || status === 'no_eligible_picks') {
      if (score !== undefined) {
        report(
          'status_score_conflict',
          'A confirmed exclusion also has a score.',
          {
            contestantId: contestant.id,
            sourceSlotIds: contestant.groups.flatMap(({ slots }) => slots),
          },
        )
        return
      }
      unranked.push({
        id: contestant.id,
        name: contestant.name,
        mascotId: contestant.mascotId,
        kind: contestant.kind,
        rank: null,
        scorePct: null,
        reason:
          status === 'confirmed_no_picks'
            ? 'no_picks'
            : 'no_eligible_picks',
      })
      return
    }

    if (score === undefined) {
      report(
        'missing_score',
        'No score or confirmed participation status is available.',
        {
          contestantId: contestant.id,
          sourceSlotIds: contestant.groups.flatMap(({ slots }) => slots),
        },
      )
      return
    }

    const entry: Omit<RankedEntry, 'rank'> = {
      id: contestant.id,
      name: contestant.name,
      mascotId: contestant.mascotId,
      kind: contestant.kind,
      scorePct: score,
    }
    if (selected?.group.name) entry.variant = selected.group.name
    ranked.push({ order, entry, score })
  })

  ranked.sort(
    (left, right) =>
      right.score - left.score || left.order - right.order,
  )

  let lastScore: number | undefined
  let lastRank = 0
  const rankings: RankedEntry[] = ranked.map(({ entry, score }, index) => {
    const rank = score === lastScore ? lastRank : index + 1
    lastScore = score
    lastRank = rank
    return { ...entry, rank }
  })

  const candidate: CardSnapshot = {
    ...metadata,
    rankings,
    unranked,
  }
  const validation = validateCard(candidate)
  if (!validation.ok) {
    report(
      'invalid_candidate_card',
      `Candidate card failed validation: ${validation.errors.join(' ')}`,
    )
    return fail()
  }

  return {
    draft: validation.card,
    publishable: diagnostics.length === 0,
    diagnostics,
  }
}
