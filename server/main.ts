import { createCardAccess, createCardAccessHandler } from './card-access.ts'
import { createApprovedCardFileReader } from './approved-card-store.ts'
import { createCardAccessServer } from './http-server.ts'
import {
  createTelegramInitDataVerifier,
  createTelegramMembershipAdapter,
} from './telegram-adapters.ts'

function requiredEnvironmentVariable(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is required.`)
  return value
}

function positiveInteger(name: string, value: string): number {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(`${name} must be a positive integer.`)
  }

  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed)) {
    throw new Error(`${name} must be a positive integer.`)
  }
  return parsed
}

const botToken = requiredEnvironmentVariable('TELEGRAM_BOT_TOKEN')
const groupId = requiredEnvironmentVariable('TELEGRAM_GROUP_ID')
const approvedDirectory = requiredEnvironmentVariable('CARDS_APPROVED_DIR')
const maxAgeSeconds = positiveInteger(
  'TELEGRAM_INIT_DATA_MAX_AGE_SECONDS',
  requiredEnvironmentVariable('TELEGRAM_INIT_DATA_MAX_AGE_SECONDS'),
)
const port = process.env.CARDS_SERVER_PORT
  ? positiveInteger('CARDS_SERVER_PORT', process.env.CARDS_SERVER_PORT)
  : 3000
const host = process.env.CARDS_SERVER_HOST || '127.0.0.1'

const access = createCardAccess({
  verifyInitData: createTelegramInitDataVerifier({
    botToken,
    maxAgeSeconds,
  }),
  getGroupMembership: createTelegramMembershipAdapter({
    botToken,
    groupId,
  }),
  readCurrentApprovedCard: createApprovedCardFileReader(approvedDirectory),
  reportOperationalFailure: (operation) => {
    console.error(`Card access operation failed: ${operation}`)
  },
})
const server = createCardAccessServer(
  createCardAccessHandler(access),
  () => console.error('Card HTTP handler failed.'),
)

server.once('error', () => {
  console.error('Card server failed to listen.')
  process.exitCode = 1
})
server.listen(port, host, () => {
  console.info(`Card API listening on ${host}:${port}.`)
})
