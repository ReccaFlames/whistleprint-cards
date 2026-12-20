import { randomUUID } from 'node:crypto'
import { validateCard, type CardSnapshot } from '../src/card-model.ts'

// Storage is injected; MemoryEditionStore is only a local simulator.
export type EditorialWorkflowErrorCode =
  | 'invalid_card'
  | 'invalid_share_link_template'
  | 'no_draft'
  | 'stale_preview'
  | 'revision_conflict'
  | 'revision_not_found'
  | 'invalid_revision'

export class EditorialWorkflowError extends Error {
  readonly code: EditorialWorkflowErrorCode
  readonly details: string[] | undefined

  constructor(
    code: EditorialWorkflowErrorCode,
    message: string,
    details?: string[],
  ) {
    super(message)
    this.name = 'EditorialWorkflowError'
    this.code = code
    this.details = details
  }
}

export type StagedDraft = {
  version: number
  expectedRevision: number
  previewId: string | null
  snapshot: CardSnapshot
}

export interface EditionStore {
  read(cardId: string): CardSnapshot | null
  readDraft(cardId: string): StagedDraft | null
  writeDraft(draft: StagedDraft): void
  readRevision(cardId: string, revision: number): CardSnapshot | null
  listRevisions(cardId: string): number[]
  publishAtomically(
    snapshot: CardSnapshot,
    expectedRevision: number,
    draftVersion: number,
    previewId: string,
  ): void
}

export type EditorialPreview = {
  previewId: string
  snapshot: CardSnapshot
}

export type ApprovalResult = {
  snapshot: CardSnapshot
  shareLink: string
}

function copyCard(snapshot: CardSnapshot): CardSnapshot {
  return {
    ...snapshot,
    rankings: snapshot.rankings.map((entry) => ({ ...entry })),
    unranked: snapshot.unranked.map((entry) => ({ ...entry })),
  }
}

function copyDraft(draft: StagedDraft): StagedDraft {
  return {
    ...draft,
    snapshot: copyCard(draft.snapshot),
  }
}

function assertValidCard(value: unknown): asserts value is CardSnapshot {
  const validation = validateCard(value)
  if (!validation.ok) {
    throw new EditorialWorkflowError(
      'invalid_card',
      'Card data failed validation.',
      validation.errors,
    )
  }
}

export class MemoryEditionStore implements EditionStore {
  private readonly editions = new Map<string, CardSnapshot>()
  private readonly revisions = new Map<string, Map<number, CardSnapshot>>()
  private readonly drafts = new Map<string, StagedDraft>()

  constructor(initialEditions: CardSnapshot[] = []) {
    for (const snapshot of initialEditions) {
      assertValidCard(snapshot)
      if (this.editions.has(snapshot.cardId)) {
        throw new EditorialWorkflowError(
          'invalid_card',
          'Initial editions must have unique card IDs.',
        )
      }
      this.editions.set(snapshot.cardId, copyCard(snapshot))
      this.revisions.set(
        snapshot.cardId,
        new Map([[snapshot.revision, copyCard(snapshot)]]),
      )
    }
  }

  read(cardId: string): CardSnapshot | null {
    const snapshot = this.editions.get(cardId)
    return snapshot ? copyCard(snapshot) : null
  }

  readDraft(cardId: string): StagedDraft | null {
    const draft = this.drafts.get(cardId)
    if (
      !draft ||
      draft.expectedRevision !== (this.editions.get(cardId)?.revision ?? 0)
    ) {
      return null
    }
    return copyDraft(draft)
  }

  writeDraft(draft: StagedDraft): void {
    assertValidCard(draft.snapshot)
    const currentRevision =
      this.editions.get(draft.snapshot.cardId)?.revision ?? 0
    if (
      currentRevision !== draft.expectedRevision ||
      draft.snapshot.revision !== draft.expectedRevision + 1
    ) {
      throw new EditorialWorkflowError(
        'revision_conflict',
        'The last-good edition changed before the draft was saved.',
      )
    }
    this.drafts.set(draft.snapshot.cardId, copyDraft(draft))
  }

  readRevision(cardId: string, revision: number): CardSnapshot | null {
    const snapshot = this.revisions.get(cardId)?.get(revision)
    return snapshot ? copyCard(snapshot) : null
  }

  listRevisions(cardId: string): number[] {
    return [...(this.revisions.get(cardId)?.keys() ?? [])].sort(
      (left, right) => left - right,
    )
  }

  publishAtomically(
    snapshot: CardSnapshot,
    expectedRevision: number,
    draftVersion: number,
    previewId: string,
  ): void {
    assertValidCard(snapshot)
    const currentRevision = this.editions.get(snapshot.cardId)?.revision ?? 0
    if (currentRevision !== expectedRevision) {
      throw new EditorialWorkflowError(
        'revision_conflict',
        'The last-good edition changed after the preview.',
      )
    }
    if (snapshot.revision !== expectedRevision + 1) {
      throw new EditorialWorkflowError(
        'invalid_revision',
        'Published revision must increment the expected revision by one.',
      )
    }
    const draft = this.readDraft(snapshot.cardId)
    if (
      !draft ||
      draft.version !== draftVersion ||
      draft.previewId !== previewId ||
      JSON.stringify(draft.snapshot) !== JSON.stringify(snapshot)
    ) {
      throw new EditorialWorkflowError(
        'stale_preview',
        'Approval requires the current, unchanged preview.',
      )
    }

    const history = this.revisions.get(snapshot.cardId) ?? new Map()
    if (history.has(snapshot.revision)) {
      throw new EditorialWorkflowError(
        'revision_conflict',
        'The approved revision already exists.',
      )
    }
    history.set(snapshot.revision, copyCard(snapshot))
    this.revisions.set(snapshot.cardId, history)
    this.editions.set(snapshot.cardId, copyCard(snapshot))
  }
}

export class EditorialApprovalWorkflow {
  private readonly store: EditionStore
  private readonly shareUrlTemplate: string

  constructor(
    store: EditionStore,
    shareUrlTemplate: string,
  ) {
    const placeholderValue = 'whistleprint_card_placeholder'
    const placeholders = shareUrlTemplate.match(/\{cardId\}/g) ?? []
    let url: URL
    try {
      url = new URL(shareUrlTemplate.replace('{cardId}', placeholderValue))
    } catch {
      throw new EditorialWorkflowError(
        'invalid_share_link_template',
        'Share link must be a Telegram Mini App URL template.',
      )
    }
    if (
      placeholders.length !== 1 ||
      url.protocol !== 'https:' ||
      url.hostname !== 't.me' ||
      url.username.length > 0 ||
      url.password.length > 0 ||
      url.hash.length > 0 ||
      url.searchParams.getAll('startapp').length !== 1 ||
      url.searchParams.get('startapp') !== placeholderValue
    ) {
      throw new EditorialWorkflowError(
        'invalid_share_link_template',
        'Share link must be a Telegram Mini App URL with one {cardId} startapp parameter.',
      )
    }
    this.store = store
    this.shareUrlTemplate = shareUrlTemplate
  }

  stageDraft(candidate: unknown): CardSnapshot {
    assertValidCard(candidate)

    const lastGood = this.store.read(candidate.cardId)
    const expectedRevision = lastGood?.revision ?? 0
    const existingDraft = this.store.readDraft(candidate.cardId)
    const snapshot = copyCard({
      ...candidate,
      revision: expectedRevision + 1,
    })
    assertValidCard(snapshot)

    this.store.writeDraft({
      version: (existingDraft?.version ?? 0) + 1,
      expectedRevision,
      previewId: null,
      snapshot,
    })
    return copyCard(snapshot)
  }

  createPreview(cardId: string): EditorialPreview {
    const draft = this.store.readDraft(cardId)
    if (!draft) {
      throw new EditorialWorkflowError('no_draft', 'There is no draft to review.')
    }

    const previewId = `preview-${randomUUID()}`
    this.store.writeDraft({ ...draft, previewId })

    return {
      previewId,
      snapshot: copyCard(draft.snapshot),
    }
  }

  approve(cardId: string, previewId: string): ApprovalResult {
    const draft = this.store.readDraft(cardId)
    if (!draft || draft.previewId !== previewId) {
      throw new EditorialWorkflowError(
        'stale_preview',
        'Approval requires the current, unchanged preview.',
      )
    }

    const shareLink = new URL(
      this.shareUrlTemplate.replace(
        '{cardId}',
        encodeURIComponent(draft.snapshot.cardId),
      ),
    ).toString()
    this.store.publishAtomically(
      copyCard(draft.snapshot),
      draft.expectedRevision,
      draft.version,
      previewId,
    )
    return {
      snapshot: copyCard(draft.snapshot),
      shareLink,
    }
  }

  restoreRevision(cardId: string, revision: number): CardSnapshot {
    const snapshot = this.store.readRevision(cardId, revision)
    if (!snapshot) {
      throw new EditorialWorkflowError(
        'revision_not_found',
        'The requested approved revision does not exist.',
      )
    }
    return this.stageDraft(snapshot)
  }

  readCurrent(cardId: string): CardSnapshot | null {
    return this.store.read(cardId)
  }

  readDraft(cardId: string): CardSnapshot | null {
    return this.store.readDraft(cardId)?.snapshot ?? null
  }

  listRevisions(cardId: string): number[] {
    return this.store.listRevisions(cardId)
  }
}
