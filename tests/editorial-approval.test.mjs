import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  EditorialApprovalWorkflow,
  EditorialWorkflowError,
  MemoryEditionStore,
} from '../tools/editorial-approval.ts'

const week15 = JSON.parse(
  readFileSync(new URL('../fixtures/matchweek-15.json', import.meta.url), 'utf8'),
)

function createWorkflow(store) {
  return new EditorialApprovalWorkflow(
    store,
    'https://t.me/example_bot/card?startapp={cardId}',
  )
}

test('preview includes the combined story and standings without writing an edition', () => {
  const store = new MemoryEditionStore([week15])
  const workflow = createWorkflow(store)
  const draft = workflow.stageDraft({
    ...week15,
    summary: 'Synthetic preview text for the approval test.',
  })

  assert.equal(draft.revision, 2)
  const preview = workflow.createPreview(week15.cardId)
  assert.equal(preview.snapshot.summary, draft.summary)
  assert.deepEqual(preview.snapshot.rankings, draft.rankings)
  assert.equal(store.read(week15.cardId).revision, 1)
})

test('editing after preview invalidates the approval token', () => {
  const store = new MemoryEditionStore([week15])
  const workflow = createWorkflow(store)
  workflow.stageDraft({ ...week15, title: 'First synthetic draft' })
  const preview = workflow.createPreview(week15.cardId)

  workflow.stageDraft({ ...week15, title: 'Second synthetic draft' })

  assert.throws(
    () => workflow.approve(week15.cardId, preview.previewId),
    (error) =>
      error instanceof EditorialWorkflowError &&
      error.code === 'stale_preview',
  )
  assert.equal(store.read(week15.cardId).revision, 1)
})

test('approval writes exactly the reviewed revision and corrections keep the link', () => {
  const store = new MemoryEditionStore([week15])
  const workflow = createWorkflow(store)
  const firstDraft = workflow.stageDraft({
    ...week15,
    summary: 'First synthetic correction.',
  })
  const firstPreview = workflow.createPreview(week15.cardId)

  const firstApproval = workflow.approve(week15.cardId, firstPreview.previewId)
  assert.deepEqual(firstApproval.snapshot, firstPreview.snapshot)
  assert.equal(firstApproval.snapshot.revision, 2)
  assert.equal(firstApproval.snapshot.summary, firstDraft.summary)
  assert.equal(
    firstApproval.shareLink,
    'https://t.me/example_bot/card?startapp=pl_2026_27_mw15',
  )
  assert.deepEqual(store.read(week15.cardId), firstApproval.snapshot)

  const correctionDraft = workflow.stageDraft({
    ...firstApproval.snapshot,
    summary: 'Second synthetic correction.',
  })
  const correctionPreview = workflow.createPreview(week15.cardId)
  const correctionApproval = workflow.approve(
    week15.cardId,
    correctionPreview.previewId,
  )

  assert.equal(correctionDraft.revision, 3)
  assert.equal(correctionApproval.snapshot.revision, 3)
  assert.equal(correctionApproval.snapshot.cardId, week15.cardId)
  assert.equal(correctionApproval.shareLink, firstApproval.shareLink)
})

test('a failed store update preserves the last good edition and emits no link', () => {
  class FailingEditionStore extends MemoryEditionStore {
    failNextWrite = true

    publishAtomically(snapshot, expectedRevision, draftVersion, previewId) {
      if (this.failNextWrite) {
        this.failNextWrite = false
        throw new Error('simulated-write-failure')
      }
      super.publishAtomically(
        snapshot,
        expectedRevision,
        draftVersion,
        previewId,
      )
    }
  }

  const store = new FailingEditionStore([week15])
  const workflow = createWorkflow(store)
  workflow.stageDraft({ ...week15, title: 'Synthetic rollback rehearsal' })
  const preview = workflow.createPreview(week15.cardId)

  assert.throws(
    () => workflow.approve(week15.cardId, preview.previewId),
    /simulated-write-failure/,
  )
  assert.deepEqual(store.read(week15.cardId), week15)

  const retry = workflow.approve(week15.cardId, preview.previewId)
  assert.equal(retry.snapshot.revision, 2)
  assert.equal(
    retry.shareLink,
    'https://t.me/example_bot/card?startapp=pl_2026_27_mw15',
  )
})

test('a concurrent edition change invalidates the pending preview', () => {
  const store = new MemoryEditionStore([week15])
  const workflow = createWorkflow(store)
  workflow.stageDraft({ ...week15, title: 'Synthetic concurrent draft' })
  const preview = workflow.createPreview(week15.cardId)
  const concurrentWorkflow = createWorkflow(store)
  const concurrentDraft = concurrentWorkflow.stageDraft({
    ...week15,
    title: 'External test revision',
  })
  const concurrentPreview = concurrentWorkflow.createPreview(week15.cardId)
  assert.equal(concurrentDraft.revision, 2)
  concurrentWorkflow.approve(week15.cardId, concurrentPreview.previewId)

  assert.throws(
    () => workflow.approve(week15.cardId, preview.previewId),
    (error) =>
      error instanceof EditorialWorkflowError &&
      error.code === 'stale_preview',
  )
  assert.equal(store.read(week15.cardId).revision, 2)
  assert.throws(
    () => workflow.approve(week15.cardId, preview.previewId),
    (error) =>
      error instanceof EditorialWorkflowError &&
      error.code === 'stale_preview',
  )
})

test('invalid drafts are rejected and returned preview copies cannot alter approval', () => {
  const store = new MemoryEditionStore([week15])
  const workflow = createWorkflow(store)
  assert.throws(
    () => workflow.stageDraft({ ...week15, schemaVersion: 2 }),
    (error) =>
      error instanceof EditorialWorkflowError && error.code === 'invalid_card',
  )

  const draft = workflow.stageDraft({
    ...week15,
    summary: 'Synthetic immutable preview.',
  })
  const preview = workflow.createPreview(week15.cardId)
  preview.snapshot.summary = 'Changed outside the workflow.'
  const approval = workflow.approve(week15.cardId, preview.previewId)

  assert.equal(approval.snapshot.summary, draft.summary)
  assert.equal(store.read(week15.cardId).summary, draft.summary)
})

test('a retained revision can be restored only as a new draft for review', () => {
  const store = new MemoryEditionStore([week15])
  const workflow = createWorkflow(store)
  const correction = workflow.stageDraft({
    ...week15,
    summary: 'Synthetic approved correction.',
  })
  const correctionPreview = workflow.createPreview(week15.cardId)
  workflow.approve(week15.cardId, correctionPreview.previewId)

  const restored = workflow.restoreRevision(week15.cardId, 1)

  assert.equal(restored.revision, 3)
  assert.equal(restored.summary, week15.summary)
  assert.equal(workflow.readCurrent(week15.cardId).summary, correction.summary)
  assert.deepEqual(workflow.listRevisions(week15.cardId), [1, 2])
  assert.throws(
    () => workflow.approve(week15.cardId, 'not-previewed'),
    (error) =>
      error instanceof EditorialWorkflowError &&
      error.code === 'stale_preview',
  )
})

test('share links must target a Telegram Mini App startapp URL', () => {
  for (const template of [
    'https://cards.example/?card={cardId}',
    'https://t.me/example_bot/card?startapp=pl_2026_27_mw15',
    'https://t.me/example_bot/card?startapp={cardId}&startapp={cardId}',
  ]) {
    assert.throws(
      () => new EditorialApprovalWorkflow(new MemoryEditionStore(), template),
      (error) =>
        error instanceof EditorialWorkflowError &&
        error.code === 'invalid_share_link_template',
    )
  }
})
