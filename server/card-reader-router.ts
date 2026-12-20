export type CardReaderMode = 'public' | 'restricted'

export function resolveCardReaderMode(value: string | undefined): CardReaderMode {
  if (value === 'public' || value === 'restricted') return value
  throw new Error(
    'CARDS_CARD_ACCESS_MODE must be public or restricted.',
  )
}

function notFoundResponse(): Response {
  return new Response(JSON.stringify({ error: 'not_found' }), {
    status: 404,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

export function createCardReaderRouter(
  mode: CardReaderMode,
  handler: (request: Request) => Promise<Response>,
): (request: Request) => Promise<Response> {
  return (request) => {
    const path = new URL(request.url).pathname
    const routeAllowed =
      mode === 'public'
        ? /^\/published\/[^/]+\.json$/.test(path)
        : /^\/api\/cards\/[^/]+$/.test(path)

    return routeAllowed ? handler(request) : Promise.resolve(notFoundResponse())
  }
}
