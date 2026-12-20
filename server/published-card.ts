import { validateCard } from '../src/card-model.ts'
import { isValidCardId } from '../src/card-routing.ts'

export type PublishedCardOperation =
  | 'read_published_card'
  | 'validate_published_card'

export type PublishedCardDependencies = {
  readCurrentApprovedCard: (cardId: string) => Promise<unknown | null>
  reportOperationalFailure: (operation: PublishedCardOperation) => void
}

function jsonResponse(status: number, body: unknown, allow?: string): Response {
  const headers = new Headers({
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  })
  if (allow) headers.set('Allow', allow)

  return new Response(JSON.stringify(body), { status, headers })
}

export function createPublishedCardHandler(
  dependencies: PublishedCardDependencies,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const route = /^\/published\/([^/]+)\.json$/.exec(
      new URL(request.url).pathname,
    )
    if (!route?.[1]) return jsonResponse(404, { error: 'not_found' })
    if (request.method !== 'GET') {
      return jsonResponse(405, { error: 'method_not_allowed' }, 'GET')
    }

    let cardId: string
    try {
      cardId = decodeURIComponent(route[1])
    } catch {
      return jsonResponse(400, { error: 'invalid_card_id' })
    }
    if (!isValidCardId(cardId)) {
      return jsonResponse(400, { error: 'invalid_card_id' })
    }

    let card: unknown | null
    try {
      card = await dependencies.readCurrentApprovedCard(cardId)
    } catch {
      dependencies.reportOperationalFailure('read_published_card')
      return jsonResponse(503, { error: 'published_card_unavailable' })
    }
    if (card === null) return jsonResponse(404, { error: 'card_not_found' })

    const validation = validateCard(card)
    if (!validation.ok || validation.card.cardId !== cardId) {
      dependencies.reportOperationalFailure('validate_published_card')
      return jsonResponse(503, { error: 'published_card_unavailable' })
    }

    return jsonResponse(200, validation.card)
  }
}
