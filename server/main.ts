import { createCardAccess, createCardAccessHandler } from './card-access.ts'
import {
  createCardReaderRouter,
  resolveCardReaderMode,
} from './card-reader-router.ts'
import { createEditorialHandler } from './editorial-access.ts'
import { createFileEditionStore } from './editorial-store.ts'
import { createCardAccessServer } from './http-server.ts'
import { createPublishedCardHandler } from './published-card.ts'
import { EditorialApprovalWorkflow } from '../tools/editorial-approval.ts'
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
const readerMode = resolveCardReaderMode(process.env.CARDS_CARD_ACCESS_MODE)
const ownerId = requiredEnvironmentVariable('TELEGRAM_OWNER_ID')
const dataDirectory = requiredEnvironmentVariable('CARDS_DATA_DIR')
const shareUrlTemplate = requiredEnvironmentVariable(
  'CARDS_TELEGRAM_SHARE_URL_TEMPLATE',
)
const maxAgeSeconds = positiveInteger(
  'TELEGRAM_INIT_DATA_MAX_AGE_SECONDS',
  requiredEnvironmentVariable('TELEGRAM_INIT_DATA_MAX_AGE_SECONDS'),
)
const port = process.env.CARDS_SERVER_PORT
  ? positiveInteger('CARDS_SERVER_PORT', process.env.CARDS_SERVER_PORT)
  : 3000
const host = process.env.CARDS_SERVER_HOST || '127.0.0.1'

const verifyInitData = createTelegramInitDataVerifier({
  botToken,
  maxAgeSeconds,
})
const editionStore = createFileEditionStore(dataDirectory)
const readCurrentApprovedCard = async (cardId: string) =>
  editionStore.read(cardId)
const cardReader =
  readerMode === 'public'
    ? createCardReaderRouter(
        'public',
        createPublishedCardHandler({
          readCurrentApprovedCard,
          reportOperationalFailure: (operation) => {
            console.error(`Published card operation failed: ${operation}`)
          },
        }),
      )
    : createCardReaderRouter(
        'restricted',
        createCardAccessHandler(
          createCardAccess({
            verifyInitData,
            getGroupMembership: createTelegramMembershipAdapter({
              botToken,
              groupId: requiredEnvironmentVariable('TELEGRAM_GROUP_ID'),
            }),
            readCurrentApprovedCard,
            reportOperationalFailure: (operation) => {
              console.error(`Card access operation failed: ${operation}`)
            },
          }),
        ),
      )
const editorial = createEditorialHandler({
  verifyInitData,
  ownerId,
  workflow: new EditorialApprovalWorkflow(editionStore, shareUrlTemplate),
  reportOperationalFailure: (operation) => {
    console.error(`Editorial operation failed: ${operation}`)
  },
})
const server = createCardAccessServer(
  async (request) => {
    if (new URL(request.url).pathname.startsWith('/api/editorial/')) {
      return editorial(request)
    }
    return cardReader(request)
  },
  () => console.error('Card HTTP handler failed.'),
)

server.once('error', () => {
  console.error('Card server failed to listen.')
  process.exitCode = 1
})
server.listen(port, host, () => {
  console.info(`Card API listening on ${host}:${port}.`)
})
