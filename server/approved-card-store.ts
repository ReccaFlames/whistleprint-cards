import { statSync, realpathSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { isValidCardId } from '../src/card-routing.ts'

function isRecord(value: unknown): value is Record<string, unknown> {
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

function resolveExistingPath(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

export function createApprovedCardFileReader(
  directory: string,
): (cardId: string) => Promise<unknown | null> {
  if (!directory) {
    throw new Error('Approved card directory is required.')
  }

  const configuredDirectory = resolve(directory)
  let approvedDirectory: string
  try {
    if (!statSync(configuredDirectory).isDirectory()) {
      throw new Error('Not a directory.')
    }
    approvedDirectory = realpathSync(configuredDirectory)
  } catch {
    throw new Error('Approved card directory must exist and be readable.')
  }

  const staticDirectories = ['public', 'dist'].map((name) =>
    resolveExistingPath(resolve(process.cwd(), name)),
  )
  if (
    staticDirectories.some(
      (staticDirectory) =>
        isWithinDirectory(staticDirectory, configuredDirectory) ||
        isWithinDirectory(staticDirectory, approvedDirectory),
    )
  ) {
    throw new Error('Approved card directory must be outside public and dist.')
  }

  return async (cardId) => {
    if (!isValidCardId(cardId)) {
      throw new Error('Approved card ID is invalid.')
    }

    let contents: string
    try {
      contents = await readFile(
        join(approvedDirectory, `${cardId}.json`),
        'utf8',
      )
    } catch (error) {
      if (isRecord(error) && error.code === 'ENOENT') return null
      throw new Error('Approved card read failed.')
    }

    try {
      const card: unknown = JSON.parse(contents)
      return card
    } catch {
      throw new Error('Approved card JSON is malformed.')
    }
  }
}
