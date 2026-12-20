import { createServer, type Server } from 'node:http'

export type CardRequestHandler = (request: Request) => Promise<Response>

function createRequestHeaders(
  source: Record<string, string | string[] | undefined>,
): Headers {
  const headers = new Headers()
  for (const [name, value] of Object.entries(source)) {
    if (typeof value === 'string') {
      headers.set(name, value)
    } else if (Array.isArray(value)) {
      headers.set(name, value.join(', '))
    }
  }
  return headers
}

function internalErrorResponse(): Response {
  return new Response(JSON.stringify({ error: 'internal_error' }), {
    status: 500,
    headers: {
      'Cache-Control': 'no-store, private',
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

export function createCardAccessServer(
  handler: CardRequestHandler,
  reportUnexpectedFailure: () => void,
): Server {
  return createServer((incoming, outgoing) => {
    incoming.resume()

    void (async () => {
      try {
        const request = new Request(
          new URL(incoming.url ?? '/', 'http://localhost'),
          {
            method: incoming.method ?? 'GET',
            headers: createRequestHeaders(incoming.headers),
          },
        )
        const response = await handler(request)
        const body = Buffer.from(await response.arrayBuffer())

        if (outgoing.destroyed) return
        outgoing.writeHead(
          response.status,
          Object.fromEntries(response.headers.entries()),
        )
        outgoing.end(body)
      } catch {
        reportUnexpectedFailure()
        if (outgoing.destroyed) return
        if (outgoing.headersSent) {
          outgoing.destroy()
          return
        }

        const response = internalErrorResponse()
        outgoing.writeHead(
          response.status,
          Object.fromEntries(response.headers.entries()),
        )
        outgoing.end(Buffer.from(await response.arrayBuffer()))
      }
    })()
  })
}
