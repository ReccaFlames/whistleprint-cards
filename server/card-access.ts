import { validateCard, type CardSnapshot } from '../src/card-model.ts'
import { isValidCardId } from '../src/card-routing.ts'

export type VerifiedTelegramIdentity = {
  userId: string
}

export type GroupMembership =
  | { status: 'creator' | 'administrator' | 'member' }
  | { status: 'restricted'; isMember: boolean }
  | { status: 'left' | 'kicked' }

export type CardAccessFailure =
  | { status: 400; error: 'invalid_card_id' }
  | { status: 401; error: 'telegram_auth_required' | 'invalid_telegram_auth' }
  | { status: 403; error: 'group_membership_required' }
  | { status: 404; error: 'card_not_found' }
  | { status: 503; error: 'card_access_unavailable' }

export type CardAccessResult =
  | { status: 200; card: CardSnapshot }
  | CardAccessFailure

export type CardAccessOperation =
  | 'verify_init_data'
  | 'validate_identity'
  | 'check_group_membership'
  | 'read_approved_card'
  | 'validate_approved_card'

export type CardAccessDependencies = {
  // Verify Telegram's signature and auth_date freshness; invalid input returns null.
  verifyInitData: (
    initData: string,
  ) => Promise<VerifiedTelegramIdentity | null>
  // Query the configured group on every call; do not cache membership.
  getGroupMembership: (userId: string) => Promise<GroupMembership>
  // Read only the current approved revision, never a draft or static fallback.
  readCurrentApprovedCard: (cardId: string) => Promise<unknown | null>
  // Report only the fixed operation category, not request data or adapter errors.
  reportOperationalFailure: (operation: CardAccessOperation) => void
}

export type CardAccess = (
  cardId: string,
  initData: string | null,
) => Promise<CardAccessResult>

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isVerifiedIdentity(value: unknown): value is VerifiedTelegramIdentity {
  return (
    isRecord(value) &&
    typeof value.userId === 'string' &&
    /^[1-9]\d*$/.test(value.userId)
  )
}

function isGroupMembership(value: unknown): value is GroupMembership {
  if (!isRecord(value)) return false

  if (
    value.status === 'creator' ||
    value.status === 'administrator' ||
    value.status === 'member' ||
    value.status === 'left' ||
    value.status === 'kicked'
  ) {
    return true
  }

  return (
    value.status === 'restricted' && typeof value.isMember === 'boolean'
  )
}

function isAllowedMembership(membership: GroupMembership): boolean {
  return (
    membership.status === 'creator' ||
    membership.status === 'administrator' ||
    membership.status === 'member' ||
    (membership.status === 'restricted' && membership.isMember)
  )
}

export function createCardAccess(
  dependencies: CardAccessDependencies,
): CardAccess {
  return async (cardId, initData) => {
    if (!isValidCardId(cardId)) {
      return { status: 400, error: 'invalid_card_id' }
    }
    if (!initData) {
      return { status: 401, error: 'telegram_auth_required' }
    }

    let identity: unknown
    try {
      identity = await dependencies.verifyInitData(initData)
    } catch {
      dependencies.reportOperationalFailure('verify_init_data')
      return { status: 503, error: 'card_access_unavailable' }
    }
    if (identity === null) {
      return { status: 401, error: 'invalid_telegram_auth' }
    }
    if (!isVerifiedIdentity(identity)) {
      dependencies.reportOperationalFailure('validate_identity')
      return { status: 503, error: 'card_access_unavailable' }
    }

    let membership: unknown
    try {
      membership = await dependencies.getGroupMembership(identity.userId)
    } catch {
      dependencies.reportOperationalFailure('check_group_membership')
      return { status: 503, error: 'card_access_unavailable' }
    }
    if (!isGroupMembership(membership)) {
      dependencies.reportOperationalFailure('check_group_membership')
      return { status: 503, error: 'card_access_unavailable' }
    }
    if (!isAllowedMembership(membership)) {
      return { status: 403, error: 'group_membership_required' }
    }

    let card: unknown
    try {
      card = await dependencies.readCurrentApprovedCard(cardId)
    } catch {
      dependencies.reportOperationalFailure('read_approved_card')
      return { status: 503, error: 'card_access_unavailable' }
    }
    if (card === null) {
      return { status: 404, error: 'card_not_found' }
    }

    const validation = validateCard(card)
    if (!validation.ok || validation.card.cardId !== cardId) {
      dependencies.reportOperationalFailure('validate_approved_card')
      return { status: 503, error: 'card_access_unavailable' }
    }

    return { status: 200, card: validation.card }
  }
}

function jsonResponse(
  status: number,
  body: unknown,
  options: { allowGet?: boolean } = {},
): Response {
  const headers = new Headers({
    'Cache-Control': 'no-store, private',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  })
  if (options.allowGet) headers.set('Allow', 'GET')

  return new Response(JSON.stringify(body), { status, headers })
}

export function createCardAccessHandler(
  access: CardAccess,
): (request: Request) => Promise<Response> {
  return async (request) => {
    const route = /^\/api\/cards\/([^/]+)$/.exec(
      new URL(request.url).pathname,
    )
    if (!route?.[1]) {
      return jsonResponse(404, { error: 'not_found' })
    }
    if (request.method !== 'GET') {
      return jsonResponse(
        405,
        { error: 'method_not_allowed' },
        { allowGet: true },
      )
    }

    let cardId: string
    try {
      cardId = decodeURIComponent(route[1])
    } catch {
      return jsonResponse(400, { error: 'invalid_card_id' })
    }

    const result = await access(
      cardId,
      request.headers.get('X-Telegram-Init-Data'),
    )
    if (result.status === 200) {
      return jsonResponse(result.status, result.card)
    }
    return jsonResponse(result.status, { error: result.error })
  }
}
