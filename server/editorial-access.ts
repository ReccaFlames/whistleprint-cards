import { validateCard } from '../src/card-model.ts'
import { isValidCardId } from '../src/card-routing.ts'
import {
  EditorialApprovalWorkflow,
  EditorialWorkflowError,
} from '../tools/editorial-approval.ts'
import type { VerifiedTelegramIdentity } from './card-access.ts'

export type EditorialOperation =
  | 'verify_owner_init_data'
  | 'validate_owner_identity'
  | 'read_editorial_data'
  | 'write_editorial_draft'
  | 'preview_editorial_draft'
  | 'approve_editorial_draft'
  | 'restore_editorial_revision'

export type EditorialAccessDependencies = {
  verifyInitData: (
    initData: string,
  ) => Promise<VerifiedTelegramIdentity | null>
  ownerId: string
  workflow: EditorialApprovalWorkflow
  reportOperationalFailure: (operation: EditorialOperation) => void
}

type EditorialRoute =
  | { kind: 'card'; cardId: string; method: 'GET' }
  | { kind: 'draft'; cardId: string; method: 'PUT' }
  | { kind: 'preview'; cardId: string; method: 'POST' }
  | { kind: 'approve'; cardId: string; method: 'POST' }
  | { kind: 'restore'; cardId: string; method: 'POST' }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function jsonResponse(
  status: number,
  body: unknown,
  allow?: string,
): Response {
  const headers = new Headers({
    'Cache-Control': 'no-store, private',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  })
  if (allow) headers.set('Allow', allow)
  return new Response(JSON.stringify(body), { status, headers })
}

function resolveRoute(request: Request): EditorialRoute | null {
  const path = new URL(request.url).pathname
  const card = /^\/api\/editorial\/cards\/([^/]+)$/.exec(path)
  if (card?.[1]) {
    return { kind: 'card', cardId: card[1], method: 'GET' }
  }
  const draft = /^\/api\/editorial\/drafts\/([^/]+)$/.exec(path)
  if (draft?.[1]) {
    return { kind: 'draft', cardId: draft[1], method: 'PUT' }
  }
  const preview = /^\/api\/editorial\/drafts\/([^/]+)\/preview$/.exec(path)
  if (preview?.[1]) {
    return { kind: 'preview', cardId: preview[1], method: 'POST' }
  }
  const approve = /^\/api\/editorial\/drafts\/([^/]+)\/approve$/.exec(path)
  if (approve?.[1]) {
    return { kind: 'approve', cardId: approve[1], method: 'POST' }
  }
  const restore = /^\/api\/editorial\/drafts\/([^/]+)\/restore$/.exec(path)
  if (restore?.[1]) {
    return { kind: 'restore', cardId: restore[1], method: 'POST' }
  }
  return null
}

function workflowErrorResponse(error: EditorialWorkflowError): Response {
  switch (error.code) {
    case 'invalid_card':
    case 'invalid_revision':
      return jsonResponse(400, { error: error.code })
    case 'no_draft':
    case 'revision_not_found':
      return jsonResponse(404, { error: error.code })
    case 'stale_preview':
    case 'revision_conflict':
      return jsonResponse(409, { error: error.code })
    case 'invalid_share_link_template':
      return jsonResponse(503, { error: 'editorial_unavailable' })
  }
}

function isVerifiedIdentity(value: unknown): value is VerifiedTelegramIdentity {
  return (
    isRecord(value) &&
    typeof value.userId === 'string' &&
    /^[1-9]\d*$/.test(value.userId) &&
    Number.isSafeInteger(Number(value.userId))
  )
}

function validOwnerId(ownerId: string): boolean {
  return (
    /^[1-9]\d*$/.test(ownerId) &&
    Number.isSafeInteger(Number(ownerId))
  )
}

async function readJsonBody(request: Request): Promise<unknown | Response> {
  let contents: string
  try {
    contents = await request.text()
  } catch {
    return jsonResponse(400, { error: 'invalid_json' })
  }
  if (Buffer.byteLength(contents, 'utf8') > 1_000_000) {
    return jsonResponse(413, { error: 'request_too_large' })
  }
  try {
    return JSON.parse(contents)
  } catch {
    return jsonResponse(400, { error: 'invalid_json' })
  }
}

export function createEditorialHandler(
  dependencies: EditorialAccessDependencies,
): (request: Request) => Promise<Response> {
  if (!validOwnerId(dependencies.ownerId)) {
    throw new Error('Telegram owner ID must be a positive safe integer.')
  }

  return async (request) => {
    const route = resolveRoute(request)
    if (!route) return jsonResponse(404, { error: 'not_found' })

    let cardId: string
    try {
      cardId = decodeURIComponent(route.cardId)
    } catch {
      return jsonResponse(400, { error: 'invalid_card_id' })
    }
    if (!isValidCardId(cardId)) {
      return jsonResponse(400, { error: 'invalid_card_id' })
    }
    if (request.method !== route.method) {
      return jsonResponse(
        405,
        { error: 'method_not_allowed' },
        route.method,
      )
    }

    const initData = request.headers.get('X-Telegram-Init-Data')
    if (!initData) {
      return jsonResponse(401, { error: 'telegram_auth_required' })
    }

    let identity: unknown
    try {
      identity = await dependencies.verifyInitData(initData)
    } catch {
      dependencies.reportOperationalFailure('verify_owner_init_data')
      return jsonResponse(503, { error: 'editorial_unavailable' })
    }
    if (identity === null) {
      return jsonResponse(401, { error: 'invalid_telegram_auth' })
    }
    if (!isVerifiedIdentity(identity)) {
      dependencies.reportOperationalFailure('validate_owner_identity')
      return jsonResponse(503, { error: 'editorial_unavailable' })
    }
    if (identity.userId !== dependencies.ownerId) {
      return jsonResponse(403, { error: 'editorial_owner_required' })
    }

    try {
      switch (route.kind) {
        case 'card':
          return jsonResponse(200, {
            current: dependencies.workflow.readCurrent(cardId),
            draft: dependencies.workflow.readDraft(cardId),
            revisions: dependencies.workflow.listRevisions(cardId),
          })
        case 'draft': {
          const candidate = await readJsonBody(request)
          if (candidate instanceof Response) return candidate
          const validation = validateCard(candidate)
          if (!validation.ok) {
            return jsonResponse(400, {
              error: 'invalid_card',
              details: validation.errors,
            })
          }
          if (validation.card.cardId !== cardId) {
            return jsonResponse(400, { error: 'card_id_mismatch' })
          }
          const draft = dependencies.workflow.stageDraft(validation.card)
          return jsonResponse(200, { draft })
        }
        case 'preview': {
          const preview = dependencies.workflow.createPreview(cardId)
          return jsonResponse(200, preview)
        }
        case 'approve': {
          const body = await readJsonBody(request)
          if (body instanceof Response) return body
          if (!isRecord(body) || typeof body.previewId !== 'string') {
            return jsonResponse(400, { error: 'invalid_approval' })
          }
          return jsonResponse(
            200,
            dependencies.workflow.approve(cardId, body.previewId),
          )
        }
        case 'restore': {
          const body = await readJsonBody(request)
          if (body instanceof Response) return body
          if (
            !isRecord(body) ||
            typeof body.revision !== 'number' ||
            !Number.isSafeInteger(body.revision) ||
            body.revision < 1
          ) {
            return jsonResponse(400, { error: 'invalid_revision' })
          }
          return jsonResponse(200, {
            draft: dependencies.workflow.restoreRevision(
              cardId,
              body.revision,
            ),
          })
        }
      }
    } catch (error) {
      if (error instanceof EditorialWorkflowError) {
        return workflowErrorResponse(error)
      }
      const operation: EditorialOperation =
        route.kind === 'card'
          ? 'read_editorial_data'
          : route.kind === 'draft'
            ? 'write_editorial_draft'
            : route.kind === 'preview'
              ? 'preview_editorial_draft'
              : route.kind === 'approve'
                ? 'approve_editorial_draft'
                : 'restore_editorial_revision'
      dependencies.reportOperationalFailure(operation)
      return jsonResponse(503, { error: 'editorial_unavailable' })
    }
  }
}
