import { isRecord } from '../contract/json.ts'

export type GatewayAuth = { authorize: string; token: string; register: string; revoke: string; resource: string }

export type GatewayToken = {
  gateway: string
  clientId: string
  accessToken: string
  refreshToken: string
  expiresAt: number
}

export type Callback = { code: string } | { error: string }

const withoutTrailingSlash = (address: string) => address.replace(/\/+$/, '')

const sameAddress = (first: string, second: string) =>
  withoutTrailingSlash(first).toLowerCase() === withoutTrailingSlash(second).toLowerCase()

export const parseGatewayAuth = (value: unknown, gateway: string): GatewayAuth | undefined => {
  if (!isRecord(value) || !URL.canParse(gateway)) return undefined
  const {
    issuer,
    authorization_endpoint: authorize,
    token_endpoint: token,
    registration_endpoint: register,
    revocation_endpoint: revoke,
    resource,
    code_challenge_methods_supported: challengeMethods,
  } = value
  const origin = new URL(gateway).origin
  const onGateway = (address: unknown): address is string =>
    typeof address === 'string' && URL.canParse(address) && new URL(address).origin === origin
  return value.contract_version === 1 &&
    typeof issuer === 'string' &&
    sameAddress(issuer, gateway) &&
    Array.isArray(challengeMethods) &&
    challengeMethods.includes('S256') &&
    onGateway(authorize) &&
    onGateway(token) &&
    onGateway(register) &&
    onGateway(revoke) &&
    onGateway(resource)
    ? { authorize, token, register, revoke, resource }
    : undefined
}

export const clientRegistration = (redirectUri: string) => ({
  client_name: 'Limelight',
  redirect_uris: [redirectUri],
  token_endpoint_auth_method: 'none',
  grant_types: ['authorization_code', 'refresh_token'],
  response_types: ['code'],
})

export const parseClientId = (value: unknown) =>
  isRecord(value) && typeof value.client_id === 'string' ? value.client_id : undefined

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')

export const randomText = (bytes: number) => base64Url(crypto.getRandomValues(new Uint8Array(bytes)))

export const codeChallenge = async (verifier: string) =>
  base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))

export const authorizeUrl = (auth: GatewayAuth, clientId: string, redirectUri: string, state: string, challenge: string) =>
  `${auth.authorize}?${new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    resource: auth.resource,
  }).toString()}`

export const parseCallback = (url: string, redirectUri: string, state: string): Callback | undefined => {
  if (!url.startsWith(`${redirectUri}?`)) return undefined
  const answer = new URL(url).searchParams
  const error = answer.get('error_description') ?? answer.get('error')
  const code = answer.get('code')
  if (error !== null) return { error }
  return code !== null && answer.get('state') === state ? { code } : { error: 'the answer did not match this sign-in.' }
}

export const parseTokenResponse = (
  value: unknown,
  gateway: string,
  clientId: string,
  now: number,
): GatewayToken | undefined =>
  isRecord(value) &&
  typeof value.access_token === 'string' &&
  typeof value.refresh_token === 'string' &&
  typeof value.expires_in === 'number'
    ? {
        gateway,
        clientId,
        accessToken: value.access_token,
        refreshToken: value.refresh_token,
        expiresAt: now + value.expires_in * 1000,
      }
    : undefined

export const parseRefusal = (value: unknown) =>
  isRecord(value) && typeof value.error === 'string'
    ? {
        error: value.error,
        description: typeof value.error_description === 'string' ? value.error_description : value.error,
      }
    : undefined

export const parseGatewayToken = (value: unknown): GatewayToken | undefined =>
  isRecord(value) &&
  typeof value.gateway === 'string' &&
  typeof value.clientId === 'string' &&
  typeof value.accessToken === 'string' &&
  typeof value.refreshToken === 'string' &&
  typeof value.expiresAt === 'number'
    ? {
        gateway: value.gateway,
        clientId: value.clientId,
        accessToken: value.accessToken,
        refreshToken: value.refreshToken,
        expiresAt: value.expiresAt,
      }
    : undefined

export type GatewayRequest = { path: string; method: string; body?: string }

export type GatewayAnswer = { status: number; body: string } | { error: string }

export type SignInAnswer = { signedIn: true } | { error: string }

export const gatewayPort = 'gateway'
export const signedInPort = 'signedIn'
export const signInPort = 'signIn'

// A path such as '@other.example/' would otherwise turn the gateway's host into a user name and send the key elsewhere.
export const gatewayRequestUrl = (gateway: string, path: string) => {
  const url = `${gateway}${path}`
  return URL.canParse(url) && new URL(url).origin === new URL(gateway).origin ? url : undefined
}

export const parseModels = (value: unknown) =>
  isRecord(value) && Array.isArray(value.data)
    ? value.data.flatMap((model: unknown) =>
        isRecord(model) && typeof model.id === 'string' ? [{ id: model.id, chat: model.mode === 'chat' }] : [],
      )
    : undefined

export const parseMcpServers = (value: unknown) =>
  isRecord(value) && isRecord(value.server_outcomes)
    ? Object.entries(value.server_outcomes).map(([name, outcome]) => ({
        name,
        status: isRecord(outcome) && typeof outcome.status === 'string' ? outcome.status : 'unknown',
      }))
    : undefined
