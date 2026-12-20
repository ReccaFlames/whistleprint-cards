import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createApprovedCardFileReader } from '../server/approved-card-store.ts'
import { createFileEditionStore } from '../server/editorial-store.ts'
import {
  EditorialApprovalWorkflow,
} from '../tools/editorial-approval.ts'

const card = JSON.parse(
  readFileSync(new URL('../fixtures/matchweek-15.json', import.meta.url)),
)

function createWorkflow(store) {
  return new EditorialApprovalWorkflow(
    store,
    'https://t.me/example_bot/card?startapp={cardId}',
  )
}

test('reader exposes only the current approved revision, never a draft or flat file', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'whistleprint-editorial-'))
  try {
    const store = createFileEditionStore(directory)
    const readCurrentApprovedCard = createApprovedCardFileReader(directory)
    const workflow = createWorkflow(store)

    await writeFile(join(directory, `${card.cardId}.json`), JSON.stringify(card))
    assert.equal(await readCurrentApprovedCard(card.cardId), null)

    const draft = workflow.stageDraft(card)
    assert.equal(draft.revision, 1)
    assert.deepEqual(workflow.readDraft(card.cardId), draft)
    assert.equal(await readCurrentApprovedCard(card.cardId), null)

    const preview = workflow.createPreview(card.cardId)
    const approval = workflow.approve(card.cardId, preview.previewId)
    assert.deepEqual(await readCurrentApprovedCard(card.cardId), approval.snapshot)
    assert.equal(await readCurrentApprovedCard('pl_2025_26_mw15'), null)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('drafts and preview tokens survive store recreation; revisions remain immutable', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'whistleprint-editorial-'))
  try {
    const firstWorkflow = createWorkflow(createFileEditionStore(directory))
    firstWorkflow.stageDraft({
      ...card,
      summary: 'Synthetic durable draft.',
    })
    const preview = firstWorkflow.createPreview(card.cardId)

    const restartedStore = createFileEditionStore(directory)
    const restartedWorkflow = createWorkflow(restartedStore)
    assert.equal(
      restartedWorkflow.readDraft(card.cardId).summary,
      'Synthetic durable draft.',
    )
    const approval = restartedWorkflow.approve(card.cardId, preview.previewId)
    assert.equal(approval.snapshot.revision, 1)

    const correction = restartedWorkflow.stageDraft({
      ...approval.snapshot,
      summary: 'Synthetic durable correction.',
    })
    const correctionPreview = restartedWorkflow.createPreview(card.cardId)
    restartedWorkflow.approve(card.cardId, correctionPreview.previewId)

    assert.equal(correction.revision, 2)
    assert.deepEqual(restartedWorkflow.listRevisions(card.cardId), [1, 2])
    assert.equal(
      restartedWorkflow.restoreRevision(card.cardId, 1).summary,
      'Synthetic durable draft.',
    )
    assert.equal(
      restartedWorkflow.readCurrent(card.cardId).summary,
      'Synthetic durable correction.',
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('rejects malformed pointers and invalid approved revisions', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'whistleprint-editorial-'))
  try {
    const store = createFileEditionStore(directory)
    const readCurrentApprovedCard = createApprovedCardFileReader(directory)
    const editionsPath = join(directory, 'editions', card.cardId)
    await mkdir(editionsPath, { recursive: true })
    await writeFile(join(editionsPath, 'current.json'), '{')
    await assert.rejects(
      readCurrentApprovedCard(card.cardId),
      /Current edition pointer is malformed/,
    )

    await writeFile(join(editionsPath, 'current.json'), 'null')
    await assert.rejects(
      readCurrentApprovedCard(card.cardId),
      /Current edition pointer is invalid/,
    )

    await writeFile(
      join(editionsPath, 'current.json'),
      JSON.stringify({ cardId: card.cardId, revision: 1 }),
    )
    await assert.rejects(
      readCurrentApprovedCard(card.cardId),
      /Current approved revision is missing/,
    )
    assert.deepEqual(store.listRevisions(card.cardId), [])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a filesystem write failure preserves the selected last-good revision', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'whistleprint-editorial-'))
  const revisionsPath = join(
    directory,
    'editions',
    card.cardId,
    'revisions',
  )
  try {
    const workflow = createWorkflow(createFileEditionStore(directory))
    const firstDraft = workflow.stageDraft(card)
    const firstPreview = workflow.createPreview(card.cardId)
    const lastGood = workflow.approve(card.cardId, firstPreview.previewId)
    assert.equal(firstDraft.revision, 1)

    workflow.stageDraft({ ...lastGood.snapshot, title: 'Synthetic failed write.' })
    const failingPreview = workflow.createPreview(card.cardId)
    if (process.getuid?.() === 0) {
      t.skip('The test process can write through the read-only directory mode.')
      return
    }
    await chmod(revisionsPath, 0o500)
    assert.throws(() =>
      workflow.approve(card.cardId, failingPreview.previewId),
    )
    assert.deepEqual(workflow.readCurrent(card.cardId), lastGood.snapshot)
  } finally {
    try {
      if (existsSync(revisionsPath)) await chmod(revisionsPath, 0o700)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }
})

test('requires a data directory outside public and dist', () => {
  assert.throws(() => createFileEditionStore(''), /data directory is required/)
  assert.throws(
    () => createFileEditionStore('public'),
    /must be outside public and dist/,
  )
  assert.throws(
    () => createFileEditionStore(process.cwd()),
    /must be outside the application/,
  )
})

test('requires private server-only permissions on the data directory', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'whistleprint-editorial-'))
  try {
    await chmod(directory, 0o755)
    assert.throws(
      () => createFileEditionStore(directory),
      /must be private to the server user/,
    )
  } finally {
    try {
      await chmod(directory, 0o700)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  }
})
