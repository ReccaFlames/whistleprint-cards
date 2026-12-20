import { randomUUID } from 'node:crypto'
import {
  closeSync,
  existsSync,
  fsyncSync,
  linkSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import {
  basename,
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
} from 'node:path'
import { validateCard, type CardSnapshot } from '../src/card-model.ts'
import { isValidCardId } from '../src/card-routing.ts'
import {
  EditorialWorkflowError,
  type EditionStore,
  type StagedDraft,
} from '../tools/editorial-approval.ts'

type JsonRecord = Record<string, unknown>
const missingFile = Symbol('missingFile')

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isWithinDirectory(directory: string, candidate: string): boolean {
  const pathFromDirectory = relative(directory, candidate)
  return (
    pathFromDirectory === '' ||
    (pathFromDirectory !== '..' &&
      !pathFromDirectory.startsWith(`..${sep}`) &&
      !isAbsolute(pathFromDirectory))
  )
}

function hasErrorCode(error: unknown, code: string): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    error.code === code
  )
}

function resolveProspectivePath(path: string): string {
  let existingPath = resolve(path)
  const suffix: string[] = []
  while (!existsSync(existingPath)) {
    const parent = dirname(existingPath)
    if (parent === existingPath) {
      throw new Error('Editorial data directory could not be resolved.')
    }
    suffix.unshift(basename(existingPath))
    existingPath = parent
  }
  return resolve(realpathSync(existingPath), ...suffix)
}

function assertOutsideStaticPaths(directory: string): void {
  const applicationDirectory = resolve(process.cwd())
  const staticDirectories = ['public', 'dist'].map((name) =>
    resolve(applicationDirectory, name),
  )
  const candidatePaths = [resolve(directory), resolveProspectivePath(directory)]

  for (const staticDirectory of staticDirectories) {
    const canonicalStaticDirectory = existsSync(staticDirectory)
      ? realpathSync(staticDirectory)
      : staticDirectory
    for (const candidate of candidatePaths) {
      if (
        isWithinDirectory(staticDirectory, candidate) ||
        isWithinDirectory(canonicalStaticDirectory, candidate)
      ) {
        throw new Error(
          'Editorial data directory must be outside public and dist.',
        )
      }
    }
  }
  const canonicalApplicationDirectory = realpathSync(applicationDirectory)
  if (
    candidatePaths.some(
      (candidate) =>
        isWithinDirectory(applicationDirectory, candidate) ||
        isWithinDirectory(canonicalApplicationDirectory, candidate),
    )
  ) {
    throw new Error('Editorial data directory must be outside the application.')
  }
}

function ensurePrivateDirectory(directory: string, root: string): string {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const canonicalDirectory = realpathSync(directory)
  if (!isWithinDirectory(root, canonicalDirectory)) {
    throw new Error('Editorial data path escapes its configured directory.')
  }
  const directoryStats = statSync(canonicalDirectory)
  if (!directoryStats.isDirectory()) {
    throw new Error('Editorial data path must be a directory.')
  }
  if (
    (directoryStats.mode & 0o700) !== 0o700 ||
    (directoryStats.mode & 0o077) !== 0
  ) {
    throw new Error('Editorial data directories must be private to the server user.')
  }
  return canonicalDirectory
}

function fsyncDirectory(directory: string): void {
  const descriptor = openSync(directory, 'r')
  try {
    fsyncSync(descriptor)
  } finally {
    closeSync(descriptor)
  }
}

function removeFileIfPresent(path: string): void {
  try {
    unlinkSync(path)
  } catch (error) {
    if (!hasErrorCode(error, 'ENOENT')) throw error
  }
}

function writeTemporaryFile(directory: string, contents: string): string {
  const path = join(directory, `.tmp-${randomUUID()}`)
  const descriptor = openSync(path, 'wx', 0o600)
  try {
    writeFileSync(descriptor, contents, 'utf8')
    fsyncSync(descriptor)
  } catch (error) {
    closeSync(descriptor)
    removeFileIfPresent(path)
    throw error
  }
  closeSync(descriptor)
  return path
}

function replaceAtomically(path: string, contents: string): void {
  const directory = dirname(path)
  const temporaryPath = writeTemporaryFile(directory, contents)
  try {
    renameSync(temporaryPath, path)
    fsyncDirectory(directory)
  } finally {
    removeFileIfPresent(temporaryPath)
  }
}

function parseJsonFile(
  path: string,
  description: string,
): unknown | typeof missingFile {
  let contents: string
  try {
    contents = readFileSync(path, 'utf8')
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) return missingFile
    throw new Error(`${description} could not be read.`)
  }
  try {
    return JSON.parse(contents)
  } catch {
    throw new Error(`${description} is malformed.`)
  }
}

function validateSnapshot(
  value: unknown,
  cardId: string,
  revision: number,
  description: string,
): CardSnapshot {
  const validation = validateCard(value)
  if (
    !validation.ok ||
    validation.card.cardId !== cardId ||
    validation.card.revision !== revision
  ) {
    throw new Error(`${description} is invalid.`)
  }
  return validation.card
}

function copyCard(snapshot: CardSnapshot): CardSnapshot {
  return {
    ...snapshot,
    rankings: snapshot.rankings.map((entry) => ({ ...entry })),
    unranked: snapshot.unranked.map((entry) => ({ ...entry })),
  }
}

function createFileEditionStore(directory: string): EditionStore {
  if (!directory) {
    throw new Error('Editorial data directory is required.')
  }
  assertOutsideStaticPaths(directory)

  let root: string
  try {
    if (!statSync(resolve(directory)).isDirectory()) {
      throw new Error('Not a directory.')
    }
    root = realpathSync(resolve(directory))
  } catch {
    throw new Error('Editorial data directory must exist and be readable.')
  }
  if (
    (statSync(root).mode & 0o700) !== 0o700 ||
    (statSync(root).mode & 0o077) !== 0
  ) {
    throw new Error('Editorial data directory must be private to the server user.')
  }
  assertOutsideStaticPaths(root)

  const draftsDirectory = ensurePrivateDirectory(join(root, 'drafts'), root)
  const editionsDirectory = ensurePrivateDirectory(join(root, 'editions'), root)
  const locksDirectory = ensurePrivateDirectory(join(root, 'locks'), root)

  function editionDirectory(cardId: string, create: boolean): string | null {
    const path = join(editionsDirectory, cardId)
    if (!create && !existsSync(path)) return null
    const canonicalPath = create
      ? ensurePrivateDirectory(path, root)
      : realpathSync(path)
    if (!isWithinDirectory(root, canonicalPath)) {
      throw new Error('Editorial edition path escapes its configured directory.')
    }
    if (!statSync(canonicalPath).isDirectory()) {
      throw new Error('Editorial edition path must be a directory.')
    }
    return canonicalPath
  }

  function readRevision(cardId: string, revision: number): CardSnapshot | null {
    const path = editionDirectory(cardId, false)
    if (!path) return null
    const revisionsPath = join(path, 'revisions')
    if (!existsSync(revisionsPath)) return null
    const canonicalRevisionsPath = realpathSync(revisionsPath)
    if (!isWithinDirectory(root, canonicalRevisionsPath)) {
      throw new Error('Editorial revision path escapes its configured directory.')
    }
    const value = parseJsonFile(
      join(canonicalRevisionsPath, `${revision}.json`),
      'Approved revision',
    )
    if (value === missingFile) return null
    return validateSnapshot(value, cardId, revision, 'Approved revision')
  }

  function readCurrent(cardId: string): CardSnapshot | null {
    const path = editionDirectory(cardId, false)
    if (!path) return null
    const pointerValue = parseJsonFile(
      join(path, 'current.json'),
      'Current edition pointer',
    )
    if (pointerValue === missingFile) return null
    if (
      !isRecord(pointerValue) ||
      pointerValue.cardId !== cardId ||
      typeof pointerValue.revision !== 'number' ||
      !Number.isSafeInteger(pointerValue.revision) ||
      pointerValue.revision < 1
    ) {
      throw new Error('Current edition pointer is invalid.')
    }
    const snapshot = readRevision(cardId, pointerValue.revision)
    if (!snapshot) {
      throw new Error('Current approved revision is missing.')
    }
    return snapshot
  }

  function readDraft(cardId: string): StagedDraft | null {
    const value = parseJsonFile(
      join(draftsDirectory, `${cardId}.json`),
      'Editorial draft',
    )
    if (value === missingFile) return null
    if (
      !isRecord(value) ||
      typeof value.version !== 'number' ||
      !Number.isSafeInteger(value.version) ||
      value.version < 1 ||
      typeof value.expectedRevision !== 'number' ||
      !Number.isSafeInteger(value.expectedRevision) ||
      value.expectedRevision < 0 ||
      !(value.previewId === null || typeof value.previewId === 'string')
    ) {
      throw new Error('Editorial draft metadata is invalid.')
    }

    const snapshot = validateSnapshot(
      value.snapshot,
      cardId,
      value.expectedRevision + 1,
      'Editorial draft',
    )
    const currentRevision = readCurrent(cardId)?.revision ?? 0
    if (currentRevision !== value.expectedRevision) return null
    return {
      version: value.version,
      expectedRevision: value.expectedRevision,
      previewId: value.previewId,
      snapshot: copyCard(snapshot),
    }
  }

  function withCardLock<T>(cardId: string, action: () => T): T {
    const lockPath = join(locksDirectory, `${cardId}.lock`)
    const token = randomUUID()
    let descriptor: number
    try {
      descriptor = openSync(lockPath, 'wx', 0o600)
    } catch (error) {
      if (!hasErrorCode(error, 'EEXIST')) {
        throw new Error('Editorial store lock could not be acquired.')
      }
      let lock: unknown
      try {
        lock = JSON.parse(readFileSync(lockPath, 'utf8'))
      } catch {
        throw new Error('Editorial store is busy.')
      }
      if (
        !isRecord(lock) ||
        typeof lock.pid !== 'number' ||
        !Number.isSafeInteger(lock.pid) ||
        lock.pid < 1
      ) {
        throw new Error('Editorial store is busy.')
      }
      try {
        process.kill(lock.pid, 0)
        throw new Error('Editorial store is busy.')
      } catch (lockError) {
        if (!hasErrorCode(lockError, 'ESRCH')) throw lockError
      }
      removeFileIfPresent(lockPath)
      try {
        descriptor = openSync(lockPath, 'wx', 0o600)
      } catch {
        throw new Error('Editorial store is busy.')
      }
    }

    try {
      writeFileSync(
        descriptor,
        JSON.stringify({ pid: process.pid, token }),
        'utf8',
      )
      fsyncSync(descriptor)
    } catch (error) {
      closeSync(descriptor)
      removeFileIfPresent(lockPath)
      throw error
    }
    closeSync(descriptor)

    const releaseLock = () => {
      const currentLock = parseJsonFile(lockPath, 'Editorial store lock')
      if (!isRecord(currentLock) || currentLock.token !== token) {
        throw new Error('Editorial store lock ownership changed.')
      }
      unlinkSync(lockPath)
      fsyncDirectory(locksDirectory)
    }
    let result: T
    try {
      result = action()
    } catch (actionError) {
      try {
        releaseLock()
      } catch (releaseError) {
        throw new AggregateError(
          [actionError, releaseError],
          'Editorial store operation and lock release both failed.',
        )
      }
      throw actionError
    }
    releaseLock()
    return result
  }

  return {
    read(cardId) {
      if (!isValidCardId(cardId)) {
        throw new Error('Editorial card ID is invalid.')
      }
      return readCurrent(cardId)
    },

    readDraft(cardId) {
      if (!isValidCardId(cardId)) {
        throw new Error('Editorial card ID is invalid.')
      }
      return readDraft(cardId)
    },

    writeDraft(draft) {
      const validation = validateCard(draft.snapshot)
      if (
        !validation.ok ||
        !isValidCardId(draft.snapshot.cardId) ||
        !Number.isSafeInteger(draft.version) ||
        draft.version < 1 ||
        !Number.isSafeInteger(draft.expectedRevision) ||
        draft.expectedRevision < 0 ||
        draft.snapshot.revision !== draft.expectedRevision + 1 ||
        !(draft.previewId === null || typeof draft.previewId === 'string')
      ) {
        throw new EditorialWorkflowError(
          'invalid_card',
          'Editorial draft data failed validation.',
        )
      }

      withCardLock(draft.snapshot.cardId, () => {
        const currentRevision =
          readCurrent(draft.snapshot.cardId)?.revision ?? 0
        if (currentRevision !== draft.expectedRevision) {
          throw new EditorialWorkflowError(
            'revision_conflict',
            'The last-good edition changed before the draft was saved.',
          )
        }
        replaceAtomically(
          join(draftsDirectory, `${draft.snapshot.cardId}.json`),
          JSON.stringify(draft),
        )
      })
    },

    readRevision(cardId, revision) {
      if (
        !isValidCardId(cardId) ||
        !Number.isSafeInteger(revision) ||
        revision < 1
      ) {
        return null
      }
      return readRevision(cardId, revision)
    },

    listRevisions(cardId) {
      if (!isValidCardId(cardId)) {
        throw new Error('Editorial card ID is invalid.')
      }
      const path = editionDirectory(cardId, false)
      if (!path) return []
      const revisionsPath = join(path, 'revisions')
      if (!existsSync(revisionsPath)) return []
      const canonicalRevisionsPath = realpathSync(revisionsPath)
      if (!isWithinDirectory(root, canonicalRevisionsPath)) {
        throw new Error('Editorial revision path escapes its configured directory.')
      }
      return readdirSync(canonicalRevisionsPath)
        .map((name) => /^([1-9]\d*)\.json$/.exec(name)?.[1])
        .filter((name): name is string => name !== undefined)
        .map(Number)
        .sort((left, right) => left - right)
    },

    publishAtomically(snapshot, expectedRevision, draftVersion, previewId) {
      const validation = validateCard(snapshot)
      if (
        !validation.ok ||
        !isValidCardId(snapshot.cardId) ||
        !Number.isSafeInteger(expectedRevision) ||
        expectedRevision < 0 ||
        snapshot.revision !== expectedRevision + 1
      ) {
        throw new EditorialWorkflowError(
          'invalid_revision',
          'Published card revision is invalid.',
        )
      }

      withCardLock(snapshot.cardId, () => {
        const currentRevision = readCurrent(snapshot.cardId)?.revision ?? 0
        if (currentRevision !== expectedRevision) {
          throw new EditorialWorkflowError(
            'revision_conflict',
            'The last-good edition changed after the preview.',
          )
        }
        const draft = readDraft(snapshot.cardId)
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

        const path = editionDirectory(snapshot.cardId, true)
        if (!path) throw new Error('Editorial edition directory is unavailable.')
        const revisionsPath = ensurePrivateDirectory(
          join(path, 'revisions'),
          root,
        )
        const revisionPath = join(
          revisionsPath,
          `${snapshot.revision}.json`,
        )
        const contents = JSON.stringify(snapshot)
        const temporaryPath = writeTemporaryFile(revisionsPath, contents)
        try {
          try {
            linkSync(temporaryPath, revisionPath)
          } catch (error) {
            if (!hasErrorCode(error, 'EEXIST')) {
              throw new Error('Immutable approved revision could not be written.')
            }
            const existing = parseJsonFile(
              revisionPath,
              'Existing approved revision',
            )
            const existingSnapshot = validateSnapshot(
              existing,
              snapshot.cardId,
              snapshot.revision,
              'Existing approved revision',
            )
            if (JSON.stringify(existingSnapshot) !== contents) {
              throw new EditorialWorkflowError(
                'revision_conflict',
                'The approved revision already exists with different content.',
              )
            }
          }
          fsyncDirectory(revisionsPath)
        } finally {
          removeFileIfPresent(temporaryPath)
        }

        replaceAtomically(
          join(path, 'current.json'),
          JSON.stringify({
            cardId: snapshot.cardId,
            revision: snapshot.revision,
          }),
        )
      })
    },
  }
}

export { createFileEditionStore }
