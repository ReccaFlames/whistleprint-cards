import { isValidCardId } from './card-routing.ts'
import { validateCard, type CardSnapshot } from './card-model.ts'

export type CardDataMode =
  | 'development'
  | 'public'
  | 'restricted'
  | 'unconfigured'

export type CardLoadFailure = 'unavailable' | 'temporary'

type CardFetcher = (
  input: string,
  init: RequestInit,
) => Promise<Response>

const developmentCardId = 'pl_2026_27_mw15'

export class CardLoadError extends Error {
  readonly kind: CardLoadFailure
  readonly details: string[] | undefined

  constructor(
    kind: CardLoadFailure,
    message: string,
    details?: string[],
  ) {
    super(message)
    this.name = 'CardLoadError'
    this.kind = kind
    this.details = details
  }
}

export function resolveCardDataMode(
  isDevelopment: boolean,
  configuredMode: string | undefined,
): CardDataMode {
  if (isDevelopment) return 'development'
  if (configuredMode === 'public' || configuredMode === 'restricted') {
    return configuredMode
  }
  return 'unconfigured'
}

export async function loadCardSnapshot(
  cardId: string,
  mode: CardDataMode,
  signal: AbortSignal,
  initData?: string,
  fetcher: CardFetcher = fetch,
): Promise<CardSnapshot> {
  if (!isValidCardId(cardId)) {
    throw new CardLoadError('unavailable', 'Card ID is invalid.')
  }

  let url: string
  const headers: Record<string, string> = {
    Accept: 'application/json',
  }

  if (mode === 'development') {
    if (cardId !== developmentCardId) {
      throw new CardLoadError('unavailable', 'Development card is unavailable.')
    }
    url = '/fixtures/matchweek-15.json'
  } else if (mode === 'public') {
    url = `/published/${encodeURIComponent(cardId)}.json`
  } else if (mode === 'restricted') {
    if (!initData) {
      throw new CardLoadError('unavailable', 'Telegram authorization is required.')
    }
    url = `/api/cards/${encodeURIComponent(cardId)}`
    headers['X-Telegram-Init-Data'] = initData
  } else {
    throw new CardLoadError('unavailable', 'Card access mode is not configured.')
  }

  let response: Response
  try {
    response = await fetcher(url, { signal, headers, cache: 'no-store' })
  } catch (error) {
    if (signal.aborted) throw error
    throw new CardLoadError('temporary', 'Card request failed.')
  }

  if (!response.ok) {
    const retryable =
      response.status === 408 ||
      response.status === 429 ||
      response.status >= 500
    const kind = retryable ? 'temporary' : 'unavailable'
    throw new CardLoadError(kind, `Card request failed with status ${response.status}.`)
  }

  let snapshot: unknown
  try {
    snapshot = await response.json()
  } catch {
    throw new CardLoadError('unavailable', 'Card data is malformed.')
  }

  const validation = validateCard(snapshot)
  if (!validation.ok) {
    throw new CardLoadError(
      'unavailable',
      'Card data failed validation.',
      validation.errors,
    )
  }
  if (validation.card.cardId !== cardId) {
    throw new CardLoadError('unavailable', 'Card ID does not match the request.')
  }

  return validation.card
}
