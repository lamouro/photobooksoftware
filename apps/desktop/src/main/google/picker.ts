import { createWriteStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import type { SkipReason } from '../../shared/photos.ts'
import type { Account } from './account.ts'
import { fieldsOf, GoogleError, type Net, send } from './net.ts'

export type Session = {
  id: string
  address: string
  isPicked: boolean
  interval: number
  timeLeft: number
}
export type Item = { id: string; address: string; name: string; isVideo: boolean; madeAt: string }

type Fields = Record<string, unknown>
type Listed = {
  id: string
  type?: string
  createTime?: string
  mediaFile?: { baseUrl?: string; mimeType?: string; filename?: string }
}

const service = 'https://photospicker.googleapis.com/v1/'
const largestFile = 512 * 1024 ** 2
const shortestInterval = 20
const usualInterval = 5000
const usualTime = 30 * 60_000
const expiredLink = new Set([400, 403, 404, 410])

const milliseconds = (duration: unknown, usual: number) => {
  const time = typeof duration === 'string' ? parseFloat(duration) * 1000 : NaN
  return Number.isNaN(time) ? usual : time
}

function problemOf(status: number, body: Fields, method: string): GoogleError {
  const { status: name, details } = (body.error ?? {}) as { status?: string; details?: unknown }
  const reasons = Array.isArray(details) ? details.map((each) => each?.reason) : []
  if (reasons.includes('SERVICE_DISABLED')) return new GoogleError('apiOff')
  if (reasons.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT')) return new GoogleError('declined')
  if (name === 'FAILED_PRECONDITION')
    return new GoogleError(method === 'POST' ? 'noPhotosAccount' : 'closedEarly')
  const isGone = method !== 'POST' && (status === 403 || status === 404)
  return new GoogleError(isGone ? 'expired' : 'failed')
}

function sessionFrom(fields: Fields): Session {
  const { id, pickerUri, mediaItemsSet } = fields
  const polling = (fields.pollingConfig ?? {}) as Fields
  const address = String(pickerUri)
  if (typeof id !== 'string') throw new GoogleError('failed')
  return {
    id,
    address,
    isPicked: mediaItemsSet === true,
    interval: Math.max(shortestInterval, milliseconds(polling.pollInterval, usualInterval)),
    timeLeft: milliseconds(polling.timeoutIn, usualTime),
  }
}

export class Picker {
  private readonly account: Account
  private readonly net: Net
  private readonly signal: AbortSignal

  constructor(account: Account, net: Net, signal: AbortSignal) {
    this.account = account
    this.net = net
    this.signal = signal
  }

  private async ask<T>(
    address: string,
    init: { method?: string; body?: string; headers?: Record<string, string> },
    read: (reply: Response, stillHere: () => void) => Promise<T>,
  ): Promise<T> {
    let token = await this.account.token()
    for (let tries = 0; tries < 2; tries += 1) {
      const headers = { ...init.headers, Authorization: `Bearer ${token}` }
      const answer = await send(
        this.net,
        address,
        { ...init, headers },
        this.signal,
        async (reply, stillHere) =>
          reply.status === 401 ? null : { value: await read(reply, stillHere) },
      )
      if (answer) return answer.value
      if (tries === 0) token = await this.account.token(token)
    }
    return this.account.end(token)
  }

  private call(path: string, method = 'GET', body?: string): Promise<Fields> {
    const headers = { 'Content-Type': 'application/json' }
    return this.ask(
      `${service}${path}`,
      { method, ...(body && { body, headers }) },
      async (reply) => {
        const fields = await fieldsOf(reply)
        if (!reply.ok) throw problemOf(reply.status, fields, method)
        return fields
      },
    )
  }

  async create(): Promise<Session> {
    const session = sessionFrom(await this.call('sessions', 'POST', '{}'))
    const { protocol, hostname } = new URL(session.address)
    if (protocol !== 'https:' || hostname !== 'photos.google.com') throw new GoogleError('failed')
    return session
  }

  async session(id: string): Promise<Session> {
    return sessionFrom(await this.call(`sessions/${encodeURIComponent(id)}`))
  }

  async remove(id: string): Promise<void> {
    await this.call(`sessions/${encodeURIComponent(id)}`, 'DELETE')
  }

  async items(sessionId: string): Promise<Map<string, Item>> {
    const items = new Map<string, Item>()
    let pageToken = ''
    do {
      const query = new URLSearchParams({
        sessionId,
        pageSize: '100',
        ...(pageToken && { pageToken }),
      })
      const page = await this.call(`mediaItems?${query.toString()}`)
      for (const { id, type, createTime, mediaFile } of (page.mediaItems ?? []) as Listed[]) {
        items.set(id, {
          id,
          address: mediaFile?.baseUrl ?? '',
          name: mediaFile?.filename || 'photo',
          isVideo: type === 'VIDEO' || Boolean(mediaFile?.mimeType?.startsWith('video/')),
          madeAt: createTime ?? '',
        })
      }
      pageToken = typeof page.nextPageToken === 'string' ? page.nextPageToken : ''
    } while (pageToken)
    return items
  }

  download({ address }: Item, path: string): Promise<SkipReason | 'expired' | null> {
    return this.ask(`${address}=d`, {}, async (reply, stillHere) => {
      if (expiredLink.has(reply.status)) return 'expired'
      if (!reply.ok || !reply.body) return 'unreadable'
      let bytes = 0
      let isTooLarge = false
      const body = reply.body
      await pipeline(async function* () {
        for await (const chunk of body) {
          stillHere()
          bytes += chunk.length
          isTooLarge = bytes > largestFile
          if (isTooLarge) return
          yield chunk
        }
      }, createWriteStream(path))
      return isTooLarge ? 'too-large' : null
    })
  }
}
