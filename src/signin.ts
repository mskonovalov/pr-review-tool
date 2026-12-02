import {
  authorizeUrl,
  clientRegistration,
  codeChallenge,
  gatewayPort,
  gatewayRequestUrl,
  parseCallback,
  parseClientId,
  parseGatewayAuth,
  parseRefusal,
  parseTokenResponse,
  randomText,
  signedInPort,
  signInPort,
  type GatewayAnswer,
  type GatewayAuth,
  type GatewayRequest,
  type GatewayToken,
  type SignInAnswer,
} from './gateway.ts'
import { clearGatewayToken, loadGatewayToken, loadGatewayUrl, saveGatewayToken } from './storage.ts'

const firstFreePort = 49152
const freePorts = 16384
const minRequestValidityMs = 60_000
const workerWakeMs = 20_000

const discover = async (gateway: string) => {
  const auth = parseGatewayAuth(await (await fetch(`${gateway}/.well-known/litellm-cli-auth`)).json(), gateway)
  if (auth === undefined) throw new Error(`${gateway} does not offer a browser sign-in.`)
  return auth
}

// A redirect would send the code and verifier, or the refresh token, to wherever it points.
const postForm = async (url: string, fields: Record<string, string>): Promise<unknown> =>
  (await fetch(url, { method: 'POST', redirect: 'error', body: new URLSearchParams(fields) })).json()

const register = async (auth: GatewayAuth, redirectUri: string) => {
  const registered = await fetch(auth.register, {
    method: 'POST',
    redirect: 'error',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(clientRegistration(redirectUri)),
  })
  const clientId = parseClientId(await registered.json())
  if (clientId === undefined) throw new Error('the gateway did not register this browser.')
  return clientId
}

const awaitCode = (tabId: number, redirectUri: string, state: string) =>
  new Promise<string>((resolve, reject) => {
    const stop = () => {
      chrome.tabs.onUpdated.removeListener(onUpdated)
      chrome.tabs.onRemoved.removeListener(onRemoved)
    }
    const onUpdated = (updatedId: number, change: { url?: string }) => {
      const callback =
        updatedId === tabId && change.url !== undefined ? parseCallback(change.url, redirectUri, state) : undefined
      if (callback === undefined) return
      stop()
      void chrome.tabs.remove(tabId)
      if ('code' in callback) resolve(callback.code)
      else reject(new Error(callback.error))
    }
    const onRemoved = (removedId: number) => {
      if (removedId !== tabId) return
      stop()
      reject(new Error('the sign-in tab was closed.'))
    }
    chrome.tabs.onUpdated.addListener(onUpdated)
    chrome.tabs.onRemoved.addListener(onRemoved)
  })

const revoke = async ({ gateway, clientId, refreshToken }: GatewayToken) => {
  const auth = await discover(gateway)
  await postForm(auth.revoke, { token: refreshToken, client_id: clientId })
}

export const signIn = async (gateway: string) => {
  const auth = await discover(gateway)
  // Nothing listens on this address: the gateway only redirects to a loopback address, and the tab's address is read instead.
  const redirectUri = `http://127.0.0.1:${String(firstFreePort + Math.floor(Math.random() * freePorts))}/callback`
  const clientId = await register(auth, redirectUri)
  const verifier = randomText(32)
  const state = randomText(16)
  const tab = await chrome.tabs.create({
    url: authorizeUrl(auth, clientId, redirectUri, state, await codeChallenge(verifier)),
  })
  if (tab.id === undefined) throw new Error('the sign-in tab did not open.')
  const answer = await postForm(auth.token, {
    grant_type: 'authorization_code',
    code: await awaitCode(tab.id, redirectUri, state),
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: verifier,
    resource: auth.resource,
  })
  const token = parseTokenResponse(answer, gateway, clientId, Date.now())
  if (token === undefined) throw new Error(parseRefusal(answer)?.description ?? 'the gateway did not issue a key.')
  const replaced = await loadGatewayToken()
  await saveGatewayToken(token)
  // The new sign-in stands even when the gateway of the replaced one cannot be reached.
  if (replaced !== undefined) await revoke(replaced).catch(() => undefined)
  return token
}

const validToken = async (minValidMs: number) => {
  const token = await loadGatewayToken()
  if (token === undefined || token.expiresAt - Date.now() >= minValidMs) return token
  const auth = await discover(token.gateway)
  const answer = await postForm(auth.token, {
    grant_type: 'refresh_token',
    refresh_token: token.refreshToken,
    client_id: token.clientId,
    resource: auth.resource,
  })
  const renewed = parseTokenResponse(answer, token.gateway, token.clientId, Date.now())
  if (renewed !== undefined) {
    await saveGatewayToken(renewed)
    return renewed
  }
  const refusal = parseRefusal(answer)
  if (refusal?.error !== 'invalid_grant') throw new Error(refusal?.description ?? 'the gateway did not renew the key.')
  await clearGatewayToken()
  return undefined
}

// A refresh token works once, so the options page and the background worker must not renew the key at the same time.
export const gatewayToken = (minValidMs: number) =>
  navigator.locks.request('gatewayToken', () => validToken(minValidMs))

export const hasValidToken = () =>
  gatewayToken(minRequestValidityMs).then(
    (token) => token !== undefined,
    () => false,
  )

export const isSignedIn = () =>
  new Promise<boolean>((resolve) => {
    const port = chrome.runtime.connect({ name: signedInPort })
    port.onMessage.addListener((signedIn: boolean) => {
      port.disconnect()
      resolve(signedIn)
    })
  })

// Chrome stops a worker that is idle for 30 seconds, less than a sign-in or a model's answer can take; an extension API call counts as activity.
const whileAwake = async <Result>(work: () => Promise<Result>) => {
  const awake = setInterval(() => {
    void chrome.runtime.getPlatformInfo()
  }, workerWakeMs)
  try {
    return await work()
  } finally {
    clearInterval(awake)
  }
}

export const signInWithSavedUrl = async (): Promise<SignInAnswer> => {
  const gateway = await loadGatewayUrl()
  if (gateway === '') {
    await chrome.runtime.openOptionsPage()
    return { error: 'enter the gateway URL on the settings page that opened.' }
  }
  try {
    await whileAwake(() => signIn(gateway))
    return { signedIn: true }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}

export const signInThroughWorker = () =>
  new Promise<void>((resolve, reject) => {
    const port = chrome.runtime.connect({ name: signInPort })
    port.onMessage.addListener((answer: SignInAnswer) => {
      port.disconnect()
      if ('error' in answer) reject(new Error(answer.error))
      else resolve()
    })
    port.onDisconnect.addListener(() => {
      reject(new Error('the background worker stopped.'))
    })
  })

const sendToGateway = async ({ path, method, body }: GatewayRequest) => {
  const token = await gatewayToken(minRequestValidityMs)
  if (token === undefined) throw new Error('not signed in.')
  const url = gatewayRequestUrl(token.gateway, path)
  if (url === undefined) throw new Error(`${path} is not a path on the gateway.`)
  const response = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${token.accessToken}`, 'content-type': 'application/json' },
    body: body ?? null,
  })
  return { status: response.status, body: await response.text() }
}

export const answerGatewayRequest = (request: GatewayRequest): Promise<GatewayAnswer> =>
  whileAwake(() => sendToGateway(request)).catch((error: unknown) => ({
    error: error instanceof Error ? error.message : String(error),
  }))

export const callGateway = (request: GatewayRequest) =>
  new Promise<{ status: number; body: string }>((resolve, reject) => {
    const port = chrome.runtime.connect({ name: gatewayPort })
    port.onMessage.addListener((answer: GatewayAnswer) => {
      port.disconnect()
      if ('error' in answer) reject(new Error(answer.error))
      else resolve(answer)
    })
    port.onDisconnect.addListener(() => {
      reject(new Error('the background worker stopped.'))
    })
    port.postMessage(request)
  })

export const signOut = async () => {
  const token = await loadGatewayToken()
  if (token === undefined) return
  await revoke(token)
  await clearGatewayToken()
}
