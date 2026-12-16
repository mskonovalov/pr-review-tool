import { isRecord, readJson } from '../../contract/json.ts'
import type { Ticket } from './ticket.ts'

export const chatPath = '/v1/chat/completions'

const maxAnswerTokens = 8_000
const maxTicketLength = 8_000

const instructions = `You read the title and description of a GitHub pull request for a code reviewer, and the ticket it was made for when one is given. Say what the pull request sets out to do: the one change its author wants reviewed. Name the specific thing that changes (the package and version, the feature, the bug, the document). Leave out the files, the side effects and whatever was changed only to make that one change possible, such as a dependency upgraded for it or tests updated to match. The ticket is background only: the pull request may do just a part of it, so go by the title and the description for what this pull request does.

Answer with JSON only, no other text, in this shape:
{"intent": "<one sentence of at most 30 words>"}`

// A model can take longer than the thirty seconds Chrome gives a background worker to receive a response; a stream starts at once.
const ticketText = (ticket: Ticket | undefined) =>
  ticket === undefined
    ? ''
    : `\n\nTicket ${ticket.id}: ${ticket.title}\n${ticket.description.slice(0, maxTicketLength)}`

export const intentRequest = (model: string, title: string, description: string, ticket: Ticket | undefined) => ({
  model,
  stream: true,
  max_tokens: maxAnswerTokens,
  messages: [
    { role: 'system', content: instructions },
    { role: 'user', content: `Title: ${title}\n\nDescription:\n${description}${ticketText(ticket)}` },
  ],
})

const chunkText = (line: string) => {
  const chunk = line.startsWith('data: ') ? readJson(line.slice('data: '.length)) : undefined
  const choices = isRecord(chunk) && Array.isArray(chunk.choices) ? chunk.choices : []
  return choices.flatMap((choice: unknown) =>
    isRecord(choice) && isRecord(choice.delta) && typeof choice.delta.content === 'string' ? [choice.delta.content] : [],
  )
}

export const chatText = (stream: string) => stream.split('\n').flatMap(chunkText).join('')

export type KeptIntent = { intent: string; ticket: string }

// The ticket may be edited, and under its id that does not show: after this long it is read again.
export const keptIntentAgeMs = 10 * 60 * 1000

// What an intent made with a ticket is kept under: the ticket's id stands in for its text, so that it is found again without reading the ticket.
export const keptIntentRequest = (model: string, title: string, description: string, tickets: string[]) =>
  JSON.stringify({ request: intentRequest(model, title, description, undefined), tickets })

export const parseKeptIntent = (text: string | undefined): KeptIntent | undefined => {
  const kept = text === undefined ? undefined : readJson(text)
  return isRecord(kept) && typeof kept.intent === 'string' && typeof kept.ticket === 'string'
    ? { intent: kept.intent, ticket: kept.ticket }
    : undefined
}

export const parseIntent = (text: string) => {
  const answer = readJson(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
  return isRecord(answer) && typeof answer.intent === 'string' ? answer.intent.trim() : undefined
}
