import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { createApprovedCardFileReader } from '../server/approved-card-store.ts'

const card = JSON.parse(
  readFileSync(new URL('../fixtures/matchweek-15.json', import.meta.url)),
)

test('reads only a valid card ID from the private approved-card directory', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'whistleprint-approved-'))
  try {
    const readCurrentApprovedCard = createApprovedCardFileReader(directory)
    assert.equal(await readCurrentApprovedCard(card.cardId), null)

    await writeFile(
      join(directory, `${card.cardId}.json`),
      JSON.stringify(card),
    )
    assert.deepEqual(await readCurrentApprovedCard(card.cardId), card)
    assert.equal(await readCurrentApprovedCard('pl_2025_26_mw15'), null)
    await assert.rejects(
      readCurrentApprovedCard('../matchweek-15'),
      /Approved card ID is invalid/,
    )

    const malformedCardId = 'pl_2026_27_mw16'
    await writeFile(join(directory, `${malformedCardId}.json`), '{')
    await assert.rejects(
      readCurrentApprovedCard(malformedCardId),
      /Approved card JSON is malformed/,
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('requires an existing directory outside the client static paths', () => {
  assert.throws(
    () => createApprovedCardFileReader(''),
    /Approved card directory is required/,
  )
  assert.throws(
    () => createApprovedCardFileReader('public'),
    /Approved card directory must be outside public and dist/,
  )
})
