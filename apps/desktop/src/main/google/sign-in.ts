import { createHash, randomBytes } from 'node:crypto'
import { listen } from './loopback.ts'
import { fieldsOf, GoogleError, type Net, send } from './net.ts'

export type Client = { id: string; secret: string }
export type Tokens = { access: string; until: number; refresh: string | null }

const scope = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly'

const signInPage = 'https://accounts.google.com/o/oauth2/v2/auth'
const tokenAddress = 'https://oauth2.googleapis.com/token'
const revokeAddress = 'https://oauth2.googleapis.com/revoke'
const timeToSignIn = 10 * 60_000
const early = 60_000
const wrongClient = new Set(['invalid_client', 'unauthorized_client', 'deleted_client'])

const random = () => randomBytes(32).toString('base64url')

async function askInBrowser(
  { id }: Client,
  challenge: string,
  net: Net,
  signal: AbortSignal,
): Promise<{ code: string; redirect: string }> {
  const state = random()
  const { redirect, answer, close } = await listen(state)
  try {
    const query = new URLSearchParams({
      client_id: id,
      redirect_uri: redirect,
      response_type: 'code',
      scope,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    })
    await net.open(`${signInPage}?${query.toString()}`, signal)
    const waiting = new AbortController()
    const late = net.sleep(timeToSignIn, AbortSignal.any([signal, waiting.signal])).catch(() => {})
    const given = await Promise.race([answer, late])
    waiting.abort()
    signal.throwIfAborted()
    if (!(given instanceof URLSearchParams)) throw new GoogleError('closedEarly')
    const code = given.get('code')
    if (!code) throw new GoogleError(given.get('error') === 'access_denied' ? 'declined' : 'failed')
    return { code, redirect }
  } finally {
    close()
  }
}

async function askForTokens(
  { id, secret }: Client,
  fields: Record<string, string>,
  net: Net,
  signal: AbortSignal,
): Promise<Tokens> {
  const body = new URLSearchParams({ client_id: id, client_secret: secret, ...fields })
  return send(net, tokenAddress, { method: 'POST', body }, signal, async (reply) => {
    const given = await fieldsOf(reply)
    if (given.error === 'invalid_grant') throw new GoogleError('signInEnded')
    if (wrongClient.has(String(given.error))) throw new GoogleError('wrongKey')
    if (!reply.ok || typeof given.access_token !== 'string') throw new GoogleError('failed')
    if (typeof given.scope === 'string' && !given.scope.split(' ').includes(scope))
      throw new GoogleError('declined')
    return {
      access: given.access_token,
      until: Date.now() + Number(given.expires_in ?? 0) * 1000 - early,
      refresh: typeof given.refresh_token === 'string' ? given.refresh_token : null,
    }
  })
}

export async function signIn(client: Client, net: Net, signal: AbortSignal): Promise<Tokens> {
  if (net.isOffline()) throw new GoogleError('offline')
  const verifier = random()
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const { code, redirect } = await askInBrowser(client, challenge, net, signal)
  const fields = { grant_type: 'authorization_code', code, code_verifier: verifier }
  return askForTokens(client, { ...fields, redirect_uri: redirect }, net, signal)
}

export const renew = (client: Client, token: string, net: Net, signal: AbortSignal) =>
  askForTokens(client, { grant_type: 'refresh_token', refresh_token: token }, net, signal)

export const revoke = (token: string, net: Net, signal: AbortSignal): Promise<boolean> =>
  send(
    net,
    revokeAddress,
    { method: 'POST', body: new URLSearchParams({ token }) },
    signal,
    async (reply) => reply.ok || (await fieldsOf(reply)).error === 'invalid_token',
  )
