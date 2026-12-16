import { readJson } from '../logic/json.ts'
import type { Models } from '../logic/models.ts'
import {
  chatPath,
  chatText,
  intentRequest,
  keptIntentAgeMs,
  keptIntentRequest,
  parseIntent,
  parseKeptIntent,
} from './intent.ts'
import {
  coreRequest,
  generatedRequest,
  goalRequest,
  jevAnswerKey,
  jevPath,
  parseCore,
  parseGenerated,
  parseGoal,
  parseRunAnswer,
  runRequest,
} from './jev.ts'
import { mcpServersPath, mcpToolPath, parseTicket, parseTicketServer, ticketIds, ticketRequest } from './ticket.ts'

export type Gateway = (request: { path: string; method: string; body?: string }) => Promise<{ status: number; body: string }>

export type AnswerStore = {
  load: (key: string) => Promise<string | undefined>
  loadRecent: (key: string, maxAgeMs: number) => Promise<string | undefined>
  save: (key: string, body: string) => Promise<void>
}

export const gatewayModels = (call: Gateway, store: AnswerStore, chatModel: () => Promise<string>): Models => {
  const askStored = async (path: string, body: string, read: (answer: string) => string) => {
    const key = await jevAnswerKey(body)
    const stored = await store.load(key)
    if (stored !== undefined) return { status: 200, body: stored }
    const answer = await call({ path, method: 'POST', body })
    const text = read(answer.body)
    // Storage can be full; the answer is then used on this page only.
    if (answer.status === 200 && text !== '') await store.save(key, text).catch(() => undefined)
    return { status: answer.status, body: text }
  }

  const askJev = (body: string) => askStored(jevPath, body, (answer) => answer)

  // A question of the queue that gets no answer fails, so that it is counted and the toolbar can say so.
  const askJevInTurn = async (body: string) => {
    const answer = await askJev(body)
    if (answer.status !== 200) throw new Error(`HTTP ${String(answer.status)}`)
    return answer
  }

  const servers: { ticket: Promise<string | undefined> | undefined } = { ticket: undefined }

  // The gateway's servers are the same for every pull request, so they are listed once for the tab.
  const ticketServerOf = () => {
    servers.ticket ??= call({ path: mcpServersPath, method: 'GET' })
      .then((answer) => parseTicketServer(readJson(answer.body)))
      .catch(() => undefined)
    return servers.ticket
  }

  const askForTicket = async (server: string | undefined, ids: string[]) => {
    if (server === undefined) return undefined
    const tickets = await Promise.all(
      ids.map(async (id) => {
        const body = JSON.stringify(ticketRequest(server, id))
        return parseTicket(id, readJson((await call({ path: mcpToolPath, method: 'POST', body })).body))
      }),
    )
    return tickets.find((ticket) => ticket !== undefined)
  }

  return {
    intent: async (title, description, branch) => {
      const server = ticketServerOf()
      const model = await chatModel()
      const ids = ticketIds(title, branch, description)
      const key = await jevAnswerKey(keptIntentRequest(model, title, description, ids))
      const kept = ids.length === 0 ? undefined : parseKeptIntent(await store.loadRecent(key, keptIntentAgeMs))
      if (kept !== undefined) return kept
      // Without the ticket the intent comes from the title and the description alone.
      const ticket = await askForTicket(await server, ids).catch(() => undefined)
      const request = intentRequest(model, title, description, ticket)
      const answer = await askStored(chatPath, JSON.stringify(request), chatText)
      const intent = parseIntent(answer.body)
      if (intent === undefined) throw new Error(`HTTP ${String(answer.status)}`)
      if (ticket === undefined) return { intent, ticket: undefined }
      // A ticket that could not be read may be readable on the next visit, so only an intent made with it is kept under its id.
      const made = { intent, ticket: ticket.id }
      await store.save(key, JSON.stringify(made)).catch(() => undefined)
      return made
    },
    goal: async (title, description, files, changes) => {
      const answer = await askJev(JSON.stringify(goalRequest(title, description, files, changes)))
      const goal = parseGoal(readJson(answer.body))
      if (goal === undefined) throw new Error(`HTTP ${String(answer.status)}`)
      return goal
    },
    core: async (intent, file, changes) => {
      const answer = await askJevInTurn(JSON.stringify(coreRequest(intent, file, changes)))
      return parseCore(readJson(answer.body))
    },
    run: async (title, file, changes, header, diff, catalogue) => {
      const answer = await askJevInTurn(JSON.stringify(runRequest(title, file, changes, header, diff, catalogue)))
      return parseRunAnswer(readJson(answer.body), catalogue)
    },
    generated: async (path, text) => {
      const answer = await askJevInTurn(JSON.stringify(generatedRequest(path, text)))
      return parseGenerated(readJson(answer.body))
    },
  }
}
