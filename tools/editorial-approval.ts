import { validateCard, type CardSnapshot } from '../src/card-model.ts'

// Models approval in memory; it is not a production publisher.
export type EditorialWorkflowErrorCode =
  | 'invalid_card'
  | 'invalid_share_base'
  | 'no_draft'
  | 'stale_preview'
  | 'revision_conflict'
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

export interface EditionStore {
  read(cardId: string): CardSnapshot | null
  publishAtomically(snapshot: CardSnapshot, expectedRevision: number): void
}

export type EditorialPreview = {
  previewId: string
  snapshot: CardSnapshot
}

export type ApprovalResult = {
  snapshot: CardSnapshot
  shareLink: string
}

type StagedDraft = {
  version: number
  expectedRevision: number
  snapshot: CardSnapshot
}

type PendingPreview = EditorialPreview & {
  draftVersion: number
  expectedRevision: number
}

function copyCard(snapshot: CardSnapshot): CardSnapshot {
  return {
    ...snapshot,
    rankings: snapshot.rankings.map((entry) => ({ ...entry })),
    unranked: snapshot.unranked.map((entry) => ({ ...entry })),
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
    }
  }

  read(cardId: string): CardSnapshot | null {
    const snapshot = this.editions.get(cardId)
    return snapshot ? copyCard(snapshot) : null
  }

  publishAtomically(snapshot: CardSnapshot, expectedRevision: number): void {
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
    this.editions.set(snapshot.cardId, copyCard(snapshot))
  }
}

export class EditorialApprovalWorkflow {
  private draft: StagedDraft | null = null
  private pendingPreview: PendingPreview | null = null
  private draftVersion = 0
  private previewSequence = 0
  private readonly store: EditionStore
  private readonly shareBaseUrl: URL

  constructor(
    store: EditionStore,
    shareBaseUrl: string,
  ) {
    const url = new URL(shareBaseUrl)
    if (
      (url.protocol !== 'https:' && url.protocol !== 'http:') ||
      url.username.length > 0 ||
      url.password.length > 0 ||
      url.search.length > 0 ||
      url.hash.length > 0
    ) {
      throw new EditorialWorkflowError(
        'invalid_share_base',
        'Share base must be an HTTP(S) URL without credentials or query data.',
      )
    }
    this.store = store
    this.shareBaseUrl = url
  }

  stageDraft(candidate: CardSnapshot): CardSnapshot {
    assertValidCard(candidate)

    const lastGood = this.store.read(candidate.cardId)
    const expectedRevision = lastGood?.revision ?? 0
    const snapshot = copyCard({
      ...candidate,
      revision: expectedRevision + 1,
    })
    assertValidCard(snapshot)

    this.draftVersion += 1
    this.draft = {
      version: this.draftVersion,
      expectedRevision,
      snapshot,
    }
    this.pendingPreview = null
    return copyCard(snapshot)
  }

  createPreview(): EditorialPreview {
    if (!this.draft) {
      throw new EditorialWorkflowError('no_draft', 'There is no draft to review.')
    }

    const previewId = `preview-${this.draft.version}-${++this.previewSequence}`
    const preview = {
      previewId,
      draftVersion: this.draft.version,
      expectedRevision: this.draft.expectedRevision,
      snapshot: copyCard(this.draft.snapshot),
    }
    this.pendingPreview = preview

    return {
      previewId,
      snapshot: copyCard(preview.snapshot),
    }
  }

  approve(previewId: string): ApprovalResult {
    const preview = this.pendingPreview
    const draft = this.draft
    if (
      !preview ||
      !draft ||
      preview.previewId !== previewId ||
      preview.draftVersion !== draft.version
    ) {
      throw new EditorialWorkflowError(
        'stale_preview',
        'Approval requires the current, unchanged preview.',
      )
    }

    const shareUrl = new URL(this.shareBaseUrl)
    shareUrl.searchParams.set('card', preview.snapshot.cardId)
    const shareLink = shareUrl.toString()
    try {
      this.store.publishAtomically(
        copyCard(preview.snapshot),
        preview.expectedRevision,
      )
    } catch (error) {
      if (
        error instanceof EditorialWorkflowError &&
        error.code === 'revision_conflict'
      ) {
        this.pendingPreview = null
        this.draft = null
      }
      throw error
    }

    this.pendingPreview = null
    this.draft = null
    return {
      snapshot: copyCard(preview.snapshot),
      shareLink,
    }
  }
}
