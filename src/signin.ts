import {
  deviceGrant,
  errorOf,
  parseDeviceSignIn,
  parseEndpoints,
  parseGatewayConfig,
  parseTokenResponse,
  scope,
  type DeviceSignIn,
  type GatewayConfig,
  type GatewayToken,
} from './gateway.ts'
import { clearGatewayToken, loadGatewayToken, saveGatewayToken } from './storage.ts'

const slowDownSeconds = 5

export const loadGateway = async () =>
  parseGatewayConfig(await (await fetch(chrome.runtime.getURL('gateway.json'))).json())

const postForm = async (url: string, fields: Record<string, string>): Promise<unknown> =>
  (await fetch(url, { method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams(fields) })).json()

const endpointsOf = async (issuer: string) => {
  const endpoints = parseEndpoints(await (await fetch(`${issuer}/.well-known/openid-configuration`)).json())
  if (endpoints === undefined) throw new Error(`${issuer} does not offer a device sign-in.`)
  return endpoints
}

const wait = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000))

const awaitApproval = async (
  tokenEndpoint: string,
  clientId: string,
  started: DeviceSignIn,
  interval: number,
  deadline: number,
): Promise<GatewayToken> => {
  if (Date.now() >= deadline) throw new Error('the sign-in was not approved in time.')
  await wait(interval)
  const answer = await postForm(tokenEndpoint, {
    client_id: clientId,
    grant_type: deviceGrant,
    device_code: started.deviceCode,
  })
  const token = parseTokenResponse(answer, undefined)
  if (token !== undefined) return token
  const error = errorOf(answer)
  if (error === 'authorization_pending') return awaitApproval(tokenEndpoint, clientId, started, interval, deadline)
  if (error === 'slow_down') return awaitApproval(tokenEndpoint, clientId, started, interval + slowDownSeconds, deadline)
  throw new Error(`Okta answered ${error ?? 'without a token'}.`)
}

export const signIn = async ({ issuer, clientId }: GatewayConfig, onCode: (userCode: string) => void) => {
  const endpoints = await endpointsOf(issuer)
  const started = parseDeviceSignIn(await postForm(endpoints.device, { client_id: clientId, scope }))
  if (started === undefined) throw new Error('Okta did not start a sign-in for this client ID.')
  onCode(started.userCode)
  await chrome.tabs.create({ url: started.approvalUrl })
  const token = await awaitApproval(
    endpoints.token,
    clientId,
    started,
    started.interval,
    Date.now() + started.expiresIn * 1000,
  )
  await saveGatewayToken(token)
  return token
}

export const gatewayToken = async ({ issuer, clientId }: GatewayConfig, minValidMs: number) => {
  const token = await loadGatewayToken()
  if (token === undefined || token.expiresAt - Date.now() >= minValidMs) return token
  const { token: tokenEndpoint } = await endpointsOf(issuer)
  const refreshed = parseTokenResponse(
    await postForm(tokenEndpoint, {
      client_id: clientId,
      grant_type: 'refresh_token',
      refresh_token: token.refreshToken,
      scope,
    }),
    token.refreshToken,
  )
  if (refreshed === undefined) await clearGatewayToken()
  else await saveGatewayToken(refreshed)
  return refreshed
}
