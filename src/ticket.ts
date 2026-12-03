import { isRecord, readJson } from './choices.ts'

export type Ticket = { id: string; title: string; description: string }

export const mcpServersPath = '/v1/mcp/server'
export const mcpToolPath = '/mcp-rest/tools/call'

const maxTicketIds = 3

export const parseHeadBranch = (value: unknown) => {
  const route = isRecord(value) && isRecord(value.payload) ? value.payload.pullRequestsLayoutRoute : undefined
  const pullRequest = isRecord(route) ? route.pullRequest : undefined
  return isRecord(pullRequest) && typeof pullRequest.headBranch === 'string' ? pullRequest.headBranch : ''
}

// A branch name is lower case, so any word-and-number pair in it may be a ticket; in prose only an upper-case key is one.
export const ticketIds = (title: string, branch: string, description: string) => {
  const written = /\b[A-Z][A-Z0-9]+-\d+\b/g
  const ids = [
    ...(title.match(written) ?? []),
    ...(branch.match(/\b[a-z][a-z0-9]+-\d+\b/gi) ?? []),
    ...(description.match(written) ?? []),
  ]
  return [...new Set(ids.map((id) => id.toUpperCase()))].slice(0, maxTicketIds)
}

export const parseTicketServer = (value: unknown) =>
  (Array.isArray(value) ? value : []).flatMap((server: unknown) =>
    isRecord(server) &&
    typeof server.server_id === 'string' &&
    typeof server.server_name === 'string' &&
    /linear/i.test(server.server_name)
      ? [server.server_id]
      : [],
  )[0]

export const ticketRequest = (server: string, id: string) => ({
  server_id: server,
  name: 'get_issue',
  arguments: { id, fields: ['title', 'description'] },
})

export const parseTicket = (id: string, value: unknown): Ticket | undefined => {
  const content = isRecord(value) && value.isError !== true && Array.isArray(value.content) ? value.content : []
  const texts = content.flatMap((part: unknown) => (isRecord(part) && typeof part.text === 'string' ? [part.text] : []))
  const issue = readJson(texts[0] ?? '')
  return isRecord(issue) && typeof issue.title === 'string'
    ? { id, title: issue.title, description: typeof issue.description === 'string' ? issue.description : '' }
    : undefined
}
