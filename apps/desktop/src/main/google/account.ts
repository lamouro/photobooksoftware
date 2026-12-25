import { join } from 'node:path'
import { isShape, isText } from '@photobook/core'
import type { GooglePasted, GoogleProblem, GoogleState } from '../../shared/google.ts'
import { Sealed, type Vault } from '../sealed.ts'
import { GoogleError, type Net } from './net.ts'
import { type Client, renew, revoke, signIn, type Tokens } from './sign-in.ts'

const idEnding = '.apps.googleusercontent.com'
const looksLikeId = /^\d+-\w+\.apps\.googleusercontent\.com$/
const looksLikeSecret = /^(?:GOCSPX-[\w-]{20,100}|[\w-]{24})$/
const isClient = isShape({ id: isText(200), secret: isText(200) })

function clientIn(text: string): Partial<Client> {
  const pasted = text.trim()
  if (looksLikeId.test(pasted)) return { id: pasted }
  if (looksLikeSecret.test(pasted)) return { secret: pasted }
  try {
    const { client_id: id, client_secret: secret } = JSON.parse(pasted).installed
    return looksLikeId.test(id) && looksLikeSecret.test(secret) ? { id, secret } : {}
  } catch {
    return {}
  }
}

export class Account {
  private readonly clientFile: Sealed
  private readonly signInFile: Sealed
  private readonly net: Net
  private tokens: Tokens | null = null
  private renewing: Promise<Tokens> | null = null

  constructor(folder: string, vault: Vault, net: Net) {
    this.clientFile = new Sealed(join(folder, 'client.json'), vault)
    this.signInFile = new Sealed(join(folder, 'sign-in.json'), vault)
    this.net = net
  }

  private async client(): Promise<Client | null> {
    const text = await this.clientFile.read()
    const stored: unknown = text && JSON.parse(text)
    return isClient(stored) ? stored : null
  }

  private async wholeClient(): Promise<Client> {
    const client = await this.client()
    if (!client?.id || !client.secret) throw new GoogleError('noKey')
    return client
  }

  async state(): Promise<GoogleState> {
    const client = await this.client()
    return {
      idEnd: client?.id ? this.clientFile.end : null,
      hasSecret: Boolean(client?.secret),
      isSignedIn: this.signInFile.end !== null,
    }
  }

  async paste(text: string): Promise<GooglePasted> {
    const given = clientIn(text)
    if (!given.id && !given.secret) return 'neither'
    const old = await this.client()
    const isOther = old?.id && given.id && given.id !== old.id
    const next = { id: '', secret: '', ...(!isOther && old), ...given }
    const end = next.id.slice(0, -idEnding.length).slice(-4)
    if (!(await this.clientFile.put(JSON.stringify(next), end))) return 'notProtected'
    if (next.id !== old?.id || next.secret !== old.secret) this.forget()
    if (given.id) return given.secret ? 'both' : 'id'
    return 'secret'
  }

  async signIn(signal: AbortSignal): Promise<void> {
    const tokens = await signIn(await this.wholeClient(), this.net, signal)
    if (!tokens.refresh) throw new GoogleError('failed')
    if (!(await this.signInFile.put(tokens.refresh, ''))) throw new GoogleError('notProtected')
    this.tokens = tokens
  }

  private forget(): void {
    this.signInFile.remove()
    this.tokens = null
  }

  private async renew(ended: GoogleProblem): Promise<Tokens> {
    const client = await this.wholeClient()
    const token = await this.signInFile.read()
    if (!token) {
      this.forget()
      throw new GoogleError('signInEnded')
    }
    try {
      const tokens = await renew(client, token, this.net, new AbortController().signal)
      if (this.signInFile.end === null) throw new GoogleError('signInEnded')
      if (tokens.refresh) await this.signInFile.put(tokens.refresh, '')
      this.tokens = tokens
      return tokens
    } catch (error) {
      if (!(error instanceof GoogleError) || error.problem !== 'signInEnded') throw error
      this.forget()
      throw new GoogleError(ended)
    }
  }

  async token(refused?: string): Promise<string> {
    const { tokens } = this
    const isFresh = tokens && Date.now() < tokens.until
    if (isFresh && tokens.access !== refused) return tokens.access
    this.renewing ??= this.renew(isFresh ? 'revoked' : 'signInEnded').finally(() => {
      this.renewing = null
    })
    return (await this.renewing).access
  }

  end(): never {
    this.forget()
    throw new GoogleError('revoked')
  }

  async signOut(signal: AbortSignal): Promise<boolean> {
    const token = await this.signInFile.read()
    this.forget()
    return token === null || revoke(token, this.net, signal).catch(() => false)
  }

  async removeKey(signal: AbortSignal): Promise<boolean> {
    const isRevoked = await this.signOut(signal)
    this.clientFile.remove()
    return isRevoked
  }
}
