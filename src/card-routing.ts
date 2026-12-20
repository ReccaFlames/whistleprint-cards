export type CardRouteError = 'missing' | 'invalid' | 'conflict'

export type CardRoute =
  | {
      status: 'ready'
      cardId: string
      source: 'browser' | 'telegram'
    }
  | {
      status: 'error'
      reason: CardRouteError
    }

export type CardIdParts = {
  season: string
  matchweek: number
}

const cardIdPattern =
  /^([a-z][a-z0-9]{0,7})_([0-9]{4})_([0-9]{2})_mw([0-9]{1,3})$/

export function parseCardId(value: unknown): CardIdParts | null {
  if (typeof value !== 'string') return null

  const match = cardIdPattern.exec(value)
  if (!match) return null

  const [, league, seasonStart, seasonEnd, round] = match
  const startYear = Number(seasonStart)
  const endYear = Number(seasonEnd)
  const matchweek = Number(round)

  const isValid =
    league === 'pl' &&
    startYear >= 1992 &&
    startYear <= 2099 &&
    endYear === (startYear + 1) % 100 &&
    matchweek >= 1 &&
    matchweek <= 38

  if (!isValid || !seasonStart || !seasonEnd) return null

  return {
    season: `${seasonStart}/${seasonEnd}`,
    matchweek,
  }
}

export function isValidCardId(value: unknown): value is string {
  return parseCardId(value) !== null
}

export function resolveCardRoute(
  search: string,
  telegramStartParam?: string,
): CardRoute {
  const params = new URLSearchParams(search)
  const browserIds = params.getAll('card')
  const telegramIds = params.getAll('tgWebAppStartParam')

  if (browserIds.length > 1 || telegramIds.length > 1) {
    return { status: 'error', reason: 'invalid' }
  }

  const ids = [...browserIds, ...telegramIds]
  if (telegramStartParam !== undefined) ids.push(telegramStartParam)
  if (ids.length === 0) return { status: 'error', reason: 'missing' }
  if (!ids.every(isValidCardId)) {
    return { status: 'error', reason: 'invalid' }
  }
  if (new Set(ids).size > 1) {
    return { status: 'error', reason: 'conflict' }
  }

  const cardId = ids[0]
  if (!cardId) return { status: 'error', reason: 'invalid' }

  return {
    status: 'ready',
    cardId,
    source: telegramIds.length > 0 || telegramStartParam !== undefined
      ? 'telegram'
      : 'browser',
  }
}
