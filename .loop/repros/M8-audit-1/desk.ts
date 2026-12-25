import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import sharp from 'sharp'
import { onTestFinished } from 'vitest'
import { Account } from '../../../apps/desktop/src/main/google/account.ts'
import { Adding } from '../../../apps/desktop/src/main/google/adding.ts'
import type { Net } from '../../../apps/desktop/src/main/google/net.ts'
import type { Vault } from '../../../apps/desktop/src/main/sealed.ts'
import type { ImportSummary } from '../../../apps/desktop/src/shared/photos.ts'
import { temporaryFolder } from '../../../apps/desktop/tests/books/testing.ts'
import { client, startStandIn } from '../../../apps/desktop/tests/google/stand-in.ts'

export const vault: Vault = {
  isAsyncEncryptionAvailable: () => Promise.resolve(true),
  encryptStringAsync: (text) => Promise.resolve(Buffer.from(text)),
  decryptStringAsync: (bytes) =>
    Promise.resolve({ result: bytes.toString(), shouldReEncrypt: false }),
}

export async function setUp(names: string[], change: Partial<Vault> = {}) {
  const bytes = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#a53' } })
    .jpeg()
    .toBuffer()
  const google = await startStandIn(names.map((name) => ({ name, bytes })))
  onTestFinished(google.close)
  const folder = temporaryFolder()
  const net: Net = {
    fetch: google.fetch,
    sleep: (time, signal) => setTimeout(Math.min(time, 50), undefined, { signal }),
    open: (address) => google.visit(address),
    isOffline: () => false,
  }
  const account = new Account(join(folder, 'Google'), Object.assign({ ...vault }, change), net)
  await account.paste(
    JSON.stringify({ installed: { client_id: client.id, client_secret: client.secret } }),
  )
  const unpackIn = join(folder, 'Unpacked')
  const adding = new Adding(account, net, unpackIn)
  const run = (onBatch = () => {}) =>
    adding.run({
      bookId: 'book',
      signal: new AbortController().signal,
      onStage: () => {},
      onProgress: () => {},
      add: async (paths) => {
        onBatch()
        const lastPhotos = paths.map((path) => ({ name: path.split(/[\\/]/).at(-1) }))
        return {
          added: paths.length,
          duplicates: 0,
          skipped: [],
          cancelled: 0,
          failure: null,
          photoIds: [],
          albums: [],
          sentIds: [],
          lastPhotos,
        } as unknown as ImportSummary
      },
    })
  return { google, account, adding, unpackIn, run }
}
