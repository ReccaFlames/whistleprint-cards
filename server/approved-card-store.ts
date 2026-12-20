import { createFileEditionStore } from './editorial-store.ts'

export function createApprovedCardFileReader(
  directory: string,
): (cardId: string) => Promise<unknown | null> {
  const store = createFileEditionStore(directory)
  return async (cardId) => store.read(cardId)
}
