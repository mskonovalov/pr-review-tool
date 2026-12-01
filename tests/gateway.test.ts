import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  errorOf,
  parseDeviceSignIn,
  parseEndpoints,
  parseGatewayConfig,
  parseGatewayToken,
  parseTokenResponse,
} from '../src/gateway.ts'

const idTokenWith = (claims: Record<string, number | string>) =>
  `header.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`

test('reads the device and token endpoints from the issuer metadata', () => {
  const metadata = {
    issuer: 'https://id.example',
    device_authorization_endpoint: 'https://id.example/device/authorize',
    token_endpoint: 'https://id.example/token',
  }
  assert.deepEqual(parseEndpoints(metadata), {
    device: 'https://id.example/device/authorize',
    token: 'https://id.example/token',
  })
  assert.equal(parseEndpoints({ token_endpoint: 'https://id.example/token' }), undefined)
})

test('reads a started device sign-in, polling every five seconds unless told otherwise', () => {
  const started = {
    device_code: 'device',
    user_code: 'ABCD-EFGH',
    verification_uri: 'https://id.example/activate',
    verification_uri_complete: 'https://id.example/activate?user_code=ABCD-EFGH',
    expires_in: 600,
  }
  const read = {
    deviceCode: 'device',
    userCode: 'ABCD-EFGH',
    approvalUrl: 'https://id.example/activate?user_code=ABCD-EFGH',
    expiresIn: 600,
  }
  assert.deepEqual(parseDeviceSignIn(started), { ...read, interval: 5 })
  assert.deepEqual(parseDeviceSignIn({ ...started, interval: 2 }), { ...read, interval: 2 })
  assert.equal(parseDeviceSignIn({ error: 'invalid_client' }), undefined)
})

test('a token answer expires when its ID token does, and keeps the refresh token when none is sent', () => {
  const idToken = idTokenWith({ exp: 1_796_108_680, name: 'Zoë' })
  assert.deepEqual(parseTokenResponse({ id_token: idToken, refresh_token: 'first', expires_in: 60 }, undefined), {
    idToken,
    refreshToken: 'first',
    expiresAt: 1_796_108_680_000,
  })
  assert.deepEqual(parseTokenResponse({ id_token: idToken }, 'first'), {
    idToken,
    refreshToken: 'first',
    expiresAt: 1_796_108_680_000,
  })
  assert.equal(parseTokenResponse({ id_token: idToken, refresh_token: 'second' }, 'first')?.refreshToken, 'second')
})

test('an answer without an ID token, an expiry or a refresh token is not a token', () => {
  assert.equal(parseTokenResponse({ error: 'authorization_pending' }, undefined), undefined)
  assert.equal(parseTokenResponse({ id_token: idTokenWith({ sub: 'user' }), refresh_token: 'first' }, undefined), undefined)
  assert.equal(parseTokenResponse({ id_token: idTokenWith({ exp: 1_796_108_680 }) }, undefined), undefined)
})

test('names the error of a refused request', () => {
  assert.equal(errorOf({ error: 'slow_down', error_description: 'Too fast.' }), 'slow_down')
  assert.equal(errorOf({ id_token: 'token' }), undefined)
})

test('stored gateway settings and tokens are read back, and anything else is dropped', () => {
  const config = { issuer: 'https://id.example', clientId: 'client' }
  const token = { idToken: 'id', refreshToken: 'refresh', expiresAt: 1_796_108_680_000 }
  assert.deepEqual(parseGatewayConfig(config), config)
  assert.equal(parseGatewayConfig({ issuer: 'https://id.example' }), undefined)
  assert.deepEqual(parseGatewayToken(token), token)
  assert.equal(parseGatewayToken({ ...token, expiresAt: 'soon' }), undefined)
  assert.equal(parseGatewayToken(undefined), undefined)
})
