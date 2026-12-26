import { join } from 'node:path'
import { isShape, isText } from '@photobook/core'
import type {
  GoogleKeyFile,
  GooglePasted,
  GoogleProblem,
  GoogleState,
} from '../../shared/google.ts'
import { Sealed, type Vault } from '../sealed.ts'
import { clientOf, looksLikeId, looksLikeSecret, readKeyFile } from './key-file.ts'
import { GoogleError, type Net } from './net.ts'
import { type Client, renew, revoke, signIn, type Tokens } from './sign-in.ts'

const idEnding = '.apps.googleusercontent.com'
const isClient = isShape({ id: isText(200), secret: isText(200) })

function clientIn(text: string): Partial<Client> {
  const pasted = text.trim()
  if (looksLikeId(pasted)) return { id: pasted }
  if (looksLikeSecret(pasted)) return { secret: pasted }
  const client = clientOf(pasted)
  return typeof client === 'string' ? {} : client
}

export class Account {
  private readonly clientFile: Sealed
  private readonly signInFile: Sealed
  private readonly net: Net
  private tokens: Tokens | null = null
  private renewing: Promise<Tokens> | null = null
  private endings = 0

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
    if (!(await this.keep(given))) return 'notProtected'
    if (given.id) return given.secret ? 'both' : 'id'
    return 'secret'
  }

  async takeFile(path: string): Promise<GoogleKeyFile> {
    const given = await readKeyFile(path)
    if (typeof given === 'string') return given
    return (await this.keep(given)) ? 'both' : 'notProtected'
  }

  private async keep(given: Partial<Client>): Promise<boolean> {
    const old = await this.client()
    const isOther = old?.id && given.id && given.id !== old.id
    const next = { id: '', secret: '', ...(!isOther && old), ...given }
    const end = next.id.slice(0, -idEnding.length).slice(-4)
    if (!(await this.clientFile.put(JSON.stringify(next), end))) return false
    if (next.id !== old?.id || next.secret !== old.secret) this.forget()
    return true
  }

  async signIn(signal: AbortSignal): Promise<void> {
    const { endings } = this
    const tokens = await signIn(await this.wholeClient(), this.net, signal)
    if (!tokens.refresh) throw new GoogleError('failed')
    if (!(await this.keepTokens(tokens, endings))) throw new GoogleError('notProtected')
  }

  private async keepTokens(tokens: Tokens, endings: number): Promise<boolean> {
    const checkCurrent = () => {
      if (endings !== this.endings) throw new GoogleError('signInEnded')
    }
    checkCurrent()
    const isKept = tokens.refresh === null || (await this.signInFile.put(tokens.refresh, ''))
    checkCurrent()
    if (isKept) this.tokens = tokens
    return isKept
  }

  private forget(): void {
    this.endings += 1
    this.signInFile.remove()
    this.tokens = null
    this.renewing = null
  }

  private async renew(ended: GoogleProblem): Promise<Tokens> {
    const { endings } = this
    const client = await this.wholeClient()
    const token = await this.signInFile.read()
    if (endings !== this.endings) throw new GoogleError('signInEnded')
    if (!token) {
      this.forget()
      throw new GoogleError('signInEnded')
    }
    try {
      const tokens = await renew(client, token, this.net, new AbortController().signal)
      if (!(await this.keepTokens(tokens, endings))) this.tokens = tokens
      return tokens
    } catch (error) {
      if (!(error instanceof GoogleError) || error.problem !== 'signInEnded') throw error
      if (endings !== this.endings) throw error
      this.forget()
      throw new GoogleError(ended)
    }
  }

  async token(refused?: string): Promise<string> {
    const { tokens } = this
    const isFresh = tokens && Date.now() < tokens.until
    if (isFresh && tokens.access !== refused) return tokens.access
    if (this.renewing) return (await this.renewing).access
    const renewing = this.renew(isFresh ? 'revoked' : 'signInEnded').finally(() => {
      if (this.renewing === renewing) this.renewing = null
    })
    this.renewing = renewing
    return (await renewing).access
  }

  end(refused: string): never {
    if (this.tokens?.access === refused) this.forget()
    throw new GoogleError('revoked')
  }

  async signOut(signal: AbortSignal): Promise<boolean> {
    const isSignedIn = this.signInFile.end !== null
    const token = (await this.signInFile.read()) ?? this.tokens?.refresh ?? null
    this.forget()
    return token === null ? !isSignedIn : revoke(token, this.net, signal).catch(() => false)
  }

  async removeKey(signal: AbortSignal): Promise<boolean> {
    const isRevoked = await this.signOut(signal)
    this.clientFile.remove()
    return isRevoked
  }
}
