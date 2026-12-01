import { isRecord, readJson } from './choices.ts'

export type GatewayConfig = { issuer: string; clientId: string }

export type GatewayToken = { idToken: string; refreshToken: string; expiresAt: number }

export type Endpoints = { device: string; token: string }

export type DeviceSignIn = { deviceCode: string; userCode: string; approvalUrl: string; expiresIn: number; interval: number }

export const scope = 'openid email profile groups offline_access'

export const deviceGrant = 'urn:ietf:params:oauth:grant-type:device_code'

const defaultIntervalSeconds = 5

export const parseGatewayConfig = (value: unknown): GatewayConfig | undefined =>
  isRecord(value) && typeof value.issuer === 'string' && typeof value.clientId === 'string'
    ? { issuer: value.issuer, clientId: value.clientId }
    : undefined

export const parseGatewayToken = (value: unknown): GatewayToken | undefined =>
  isRecord(value) &&
  typeof value.idToken === 'string' &&
  typeof value.refreshToken === 'string' &&
  typeof value.expiresAt === 'number'
    ? { idToken: value.idToken, refreshToken: value.refreshToken, expiresAt: value.expiresAt }
    : undefined

export const parseEndpoints = (value: unknown): Endpoints | undefined =>
  isRecord(value) && typeof value.device_authorization_endpoint === 'string' && typeof value.token_endpoint === 'string'
    ? { device: value.device_authorization_endpoint, token: value.token_endpoint }
    : undefined

export const parseDeviceSignIn = (value: unknown): DeviceSignIn | undefined => {
  if (!isRecord(value)) return undefined
  const { device_code: deviceCode, user_code: userCode, verification_uri_complete: approvalUrl, expires_in: expiresIn } = value
  return typeof deviceCode === 'string' &&
    typeof userCode === 'string' &&
    typeof approvalUrl === 'string' &&
    typeof expiresIn === 'number'
    ? {
        deviceCode,
        userCode,
        approvalUrl,
        expiresIn,
        interval: typeof value.interval === 'number' ? value.interval : defaultIntervalSeconds,
      }
    : undefined
}

const expiryOf = (idToken: string) => {
  const payload = idToken.split('.')[1]
  const claims = payload === undefined ? undefined : readJson(atob(payload.replaceAll('-', '+').replaceAll('_', '/')))
  return isRecord(claims) && typeof claims.exp === 'number' ? claims.exp * 1000 : undefined
}

export const parseTokenResponse = (value: unknown, previousRefreshToken: string | undefined): GatewayToken | undefined => {
  if (!isRecord(value) || typeof value.id_token !== 'string') return undefined
  const refreshToken = typeof value.refresh_token === 'string' ? value.refresh_token : previousRefreshToken
  const expiresAt = expiryOf(value.id_token)
  return refreshToken === undefined || expiresAt === undefined
    ? undefined
    : { idToken: value.id_token, refreshToken, expiresAt }
}

export const errorOf = (value: unknown) => (isRecord(value) && typeof value.error === 'string' ? value.error : undefined)
