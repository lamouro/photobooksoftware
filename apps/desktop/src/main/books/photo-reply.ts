import type { Id } from '@photobook/core'
import type { PhotoStore } from './photo-store.ts'

const types: [type: string, start: RegExp][] = [
  ['image/jpeg', /^\xff\xd8\xff/],
  ['image/png', /^\x89PNG/],
  ['image/webp', /^RIFF[^]{4}WEBP/],
]
const photoPath = /^\/photos\/([\w-]+)\/(\w+)\/(thumbnail|preview)$/

export function photoReply(
  address: string,
  photosOf: (sessionId: Id) => PhotoStore | undefined,
): Response | undefined {
  const { pathname } = new URL(address)
  if (!pathname.startsWith('/photos/')) return undefined
  const [, sessionId = '', fingerprint = '', kind] = photoPath.exec(pathname) ?? []
  const bytes = photosOf(sessionId)?.read(fingerprint, kind === 'preview' ? 'preview' : 'thumbnail')
  const start = bytes?.subarray(0, 16).toString('latin1') ?? ''
  const type = types.find(([, pattern]) => pattern.test(start))?.[0]
  if (!bytes || !type) return new Response(null, { status: 404 })
  return new Response(new Uint8Array(bytes), {
    headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' },
  })
}
