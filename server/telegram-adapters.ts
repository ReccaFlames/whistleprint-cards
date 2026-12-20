import { createHmac, timingSafeEqual } from 'node:crypto'
import type {
  GroupMembership,
  VerifiedTelegramIdentity,
} from './card-access.ts'

export type TelegramInitDataVerifierOptions = {
  botToken: string
  maxAgeSeconds: number
  futureClockSkewSeconds?: number
  nowSeconds?: () => number
}

export type TelegramMembershipAdapterOptions = {
  botToken: string
  groupId: string
  fetchImpl?: typeof fetch
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function compareKeys(
  [left]: [string, string],
  [right]: [string, string],
): number {
  return left < right ? -1 : left > right ? 1 : 0
}

function readUserId(value: string | null): string | null {
  if (!value) return null

  try {
    const user: unknown = JSON.parse(value)
    if (
      !isRecord(user) ||
      typeof user.id !== 'number' ||
      !Number.isSafeInteger(user.id) ||
      user.id <= 0
    ) {
      return null
    }

    return String(user.id)
  } catch {
    return null
  }
}

export function createTelegramInitDataVerifier({
  botToken,
  maxAgeSeconds,
  futureClockSkewSeconds = 0,
  nowSeconds = () => Math.floor(Date.now() / 1000),
}: TelegramInitDataVerifierOptions): (
  initData: string,
) => Promise<VerifiedTelegramIdentity | null> {
  if (!botToken || botToken.trim() !== botToken) {
    throw new Error('Telegram bot token is required.')
  }
  if (!Number.isSafeInteger(maxAgeSeconds) || maxAgeSeconds < 1) {
    throw new Error('A positive Telegram initData maximum age is required.')
  }
  if (
    !Number.isSafeInteger(futureClockSkewSeconds) ||
    futureClockSkewSeconds < 0
  ) {
    throw new Error('Telegram initData clock skew must be non-negative.')
  }

  return async (initData) => {
    if (typeof initData !== 'string' || initData.length === 0) return null

    const entries = [...new URLSearchParams(initData).entries()]
    if (new Set(entries.map(([key]) => key)).size !== entries.length) {
      return null
    }

    const parameters = new Map(entries)
    const suppliedHash = parameters.get('hash')
    if (!suppliedHash || !/^[a-f\d]{64}$/i.test(suppliedHash)) return null

    const dataCheckString = entries
      .filter(([key]) => key !== 'hash')
      .sort(compareKeys)
      .map(([key, value]) => `${key}=${value}`)
      .join('\n')
    const secretKey = createHmac('sha256', 'WebAppData')
      .update(botToken)
      .digest()
    const calculatedHash = createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest()
    const expectedHash = Buffer.from(suppliedHash, 'hex')

    if (!timingSafeEqual(calculatedHash, expectedHash)) return null

    const authDateValue = parameters.get('auth_date')
    if (!authDateValue || !/^(0|[1-9]\d*)$/.test(authDateValue)) {
      return null
    }
    const authDate = Number(authDateValue)
    if (!Number.isSafeInteger(authDate)) return null

    const now = nowSeconds()
    if (!Number.isSafeInteger(now) || now < 0) {
      throw new Error('Telegram verifier clock returned an invalid timestamp.')
    }
    if (
      authDate > now + futureClockSkewSeconds ||
      now - authDate > maxAgeSeconds
    ) {
      return null
    }

    const userId = readUserId(parameters.get('user') ?? null)
    return userId ? { userId } : null
  }
}

function readGroupMembership(value: unknown): GroupMembership {
  if (!isRecord(value)) {
    throw new Error('Telegram getChatMember request failed.')
  }

  switch (value.status) {
    case 'creator':
    case 'administrator':
    case 'member':
    case 'left':
    case 'kicked':
      return { status: value.status }
    case 'restricted':
      if (typeof value.is_member === 'boolean') {
        return { status: 'restricted', isMember: value.is_member }
      }
      break
  }

  throw new Error('Telegram getChatMember request failed.')
}

export function createTelegramMembershipAdapter({
  botToken,
  groupId,
  fetchImpl = globalThis.fetch,
}: TelegramMembershipAdapterOptions): (
  userId: string,
) => Promise<GroupMembership> {
  if (!botToken || botToken.trim() !== botToken) {
    throw new Error('Telegram bot token is required.')
  }
  if (!groupId || groupId.trim() !== groupId) {
    throw new Error('Telegram group ID is required.')
  }

  return async (userId) => {
    const numericUserId = Number(userId)
    if (
      !/^[1-9]\d*$/.test(userId) ||
      !Number.isSafeInteger(numericUserId)
    ) {
      throw new Error('Telegram getChatMember request failed.')
    }

    let response: Response
    try {
      response = await fetchImpl(
        `https://api.telegram.org/bot${botToken}/getChatMember`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: groupId,
            user_id: numericUserId,
          }),
          signal: AbortSignal.timeout(10_000),
        },
      )
    } catch {
      throw new Error('Telegram getChatMember request failed.')
    }
    if (!response.ok) {
      throw new Error('Telegram getChatMember request failed.')
    }

    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      throw new Error('Telegram getChatMember request failed.')
    }
    if (!isRecord(payload) || payload.ok !== true) {
      throw new Error('Telegram getChatMember request failed.')
    }

    return readGroupMembership(payload.result)
  }
}
