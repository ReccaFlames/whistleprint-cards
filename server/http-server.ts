import { createServer, type Server } from 'node:http'

export type CardRequestHandler = (request: Request) => Promise<Response>

const maxRequestBodyBytes = 1_000_000

class RequestBodyTooLargeError extends Error {
  constructor() {
    super('Request body exceeded the configured limit.')
    this.name = 'RequestBodyTooLargeError'
  }
}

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

async function readRequestBody(
  incoming: import('node:http').IncomingMessage,
): Promise<Buffer> {
  const chunks: Buffer[] = []
  let totalBytes = 0
  let tooLarge = false

  for await (const chunk of incoming) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    if (tooLarge) continue
    totalBytes += bytes.byteLength
    if (totalBytes > maxRequestBodyBytes) {
      tooLarge = true
      chunks.length = 0
      continue
    }
    chunks.push(bytes)
  }

  if (tooLarge) throw new RequestBodyTooLargeError()
  return Buffer.concat(chunks)
}

function requestTooLargeResponse(): Response {
  return new Response(JSON.stringify({ error: 'request_too_large' }), {
    status: 413,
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
    void (async () => {
      try {
        const method = incoming.method ?? 'GET'
        let requestBody: Buffer
        try {
          requestBody = await readRequestBody(incoming)
        } catch (error) {
          if (error instanceof RequestBodyTooLargeError) {
            const response = requestTooLargeResponse()
            outgoing.writeHead(
              response.status,
              Object.fromEntries(response.headers.entries()),
            )
            outgoing.end(Buffer.from(await response.arrayBuffer()))
            return
          }
          throw error
        }
        const requestInit: RequestInit = {
          method,
          headers: createRequestHeaders(incoming.headers),
        }
        if (
          method !== 'GET' &&
          method !== 'HEAD' &&
          requestBody.byteLength > 0
        ) {
          requestInit.body = requestBody
        }
        const request = new Request(
          new URL(incoming.url ?? '/', 'http://localhost'),
          requestInit,
        )
        const response = await handler(request)
        const responseBody = Buffer.from(await response.arrayBuffer())

        if (outgoing.destroyed) return
        outgoing.writeHead(
          response.status,
          Object.fromEntries(response.headers.entries()),
        )
        outgoing.end(responseBody)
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
