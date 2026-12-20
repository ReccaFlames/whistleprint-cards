import { readFileSync } from 'node:fs'
import { stdin, stdout } from 'node:process'
import { createInterface } from 'node:readline/promises'
import {
  EditorialApprovalWorkflow,
  MemoryEditionStore,
} from '../tools/editorial-approval.ts'

const card = JSON.parse(
  readFileSync(new URL('../fixtures/matchweek-15.json', import.meta.url), 'utf8'),
)
const store = new MemoryEditionStore([card])
const workflow = new EditorialApprovalWorkflow(
  store,
  'https://t.me/example_bot/card?startapp={cardId}',
)
workflow.stageDraft(card)
const preview = workflow.createPreview(card.cardId)

stdout.write('LOCAL SIMULATION ONLY — no files or messages are written.\n')
stdout.write(`\n${preview.snapshot.title} · ${preview.snapshot.cardId}\n`)
stdout.write(`Preview revision ${preview.snapshot.revision}\n\n`)
stdout.write(`${preview.snapshot.summary}\n\n`)
stdout.write('Weekly standings:\n')
for (const entry of preview.snapshot.rankings) {
  const variant = entry.variant ? ` (${entry.variant})` : ''
  stdout.write(
    `${entry.rank}. ${entry.name}${variant} — ${entry.scorePct}%\n`,
  )
}
for (const entry of preview.snapshot.unranked) {
  stdout.write(`${entry.name} — ${entry.reason}\n`)
}

const prompt = createInterface({ input: stdin, output: stdout })
let answer
try {
  answer = await prompt.question('\nApprove this exact preview in memory? [y/N] ')
} finally {
  prompt.close()
}

if (answer.trim().toLowerCase() !== 'y') {
  stdout.write('No approval; the last-good edition remains unchanged.\n')
} else {
  const approval = workflow.approve(card.cardId, preview.previewId)
  stdout.write(
    `Simulated approval: ${approval.snapshot.cardId} revision ${approval.snapshot.revision}.\n`,
  )
  stdout.write(`Example share link (not sent): ${approval.shareLink}\n`)
}
