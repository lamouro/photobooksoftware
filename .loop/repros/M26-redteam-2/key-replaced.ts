import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { Account } from '../../../apps/desktop/src/main/google/account.ts'
import { Adding } from '../../../apps/desktop/src/main/google/adding.ts'

const flipped = (bytes: Buffer) => Buffer.from(bytes.map((byte) => byte ^ 0x5a))
const vault = {
  isAsyncEncryptionAvailable: async () => true,
  encryptStringAsync: async (text: string) => flipped(Buffer.from(text)),
  decryptStringAsync: async (sealed: Buffer) => ({
    result: flipped(sealed).toString(),
    shouldReEncrypt: false,
  }),
}
const secret = ['GOCSPX', 'made-up-for-tests-only-0000'].join('-')
const oldId = '11-old.apps.googleusercontent.com'
const newId = '22-new.apps.googleusercontent.com'
const file = (id: string) => JSON.stringify({ installed: { client_id: id, client_secret: secret } })

const tabs: string[] = []
const finish = async (address: string) => {
  const asked = new URL(address).searchParams
  const reply = new URL(asked.get('redirect_uri')!)
  reply.searchParams.set('state', asked.get('state')!)
  reply.searchParams.set('code', asked.get('client_id')!)
  await fetch(reply)
}
let staysOpen = true
const net = {
  isOffline: () => false,
  sleep: (time: number, signal: AbortSignal) => setTimeout(time, undefined, { signal }),
  open: async (address: string) => {
    tabs.push(address)
    if (!staysOpen) await finish(address)
  },
  fetch: (async (input, init) => {
    const { hostname } = new URL(String(input))
    if (hostname !== 'oauth2.googleapis.com') {
      return Response.json({ id: 's1', pickerUri: 'https://photos.google.com/picker/s1' })
    }
    const body = new URLSearchParams(String(init?.body))
    const issuedTo = body.get('code') ?? body.get('refresh_token')
    return issuedTo === body.get('client_id')
      ? Response.json({ access_token: 'made-up', expires_in: 3600, refresh_token: issuedTo })
      : Response.json({ error: 'unauthorized_client' }, { status: 401 })
  }) as typeof fetch,
}

const folder = mkdtempSync(join(tmpdir(), 'key-replaced-'))
const start = () => {
  const account = new Account(join(folder, 'Google'), vault, net)
  return { account, adding: new Adding(account, net, join(folder, 'Unpacked')) }
}
const signal = () => new AbortController().signal
const { account, adding } = start()
writeFileSync(join(folder, 'old.json'), file(oldId))
writeFileSync(join(folder, 'new.json'), file(newId))
await account.takeFile(join(folder, 'old.json'))
const waiting = adding.test(signal())
while (!tabs.length) await setTimeout(5)
console.log('key file replaced:', await account.takeFile(join(folder, 'new.json')))
await finish(tabs[0]!)
console.log('sign-in for the old key ended with', await waiting)
console.log('signed in with the new key, never asked:', (await account.state()).isSignedIn)
staysOpen = false
const answer = await start().adding.test(signal())
console.log('test of the new key after a restart:', answer ?? 'works')
rmSync(folder, { recursive: true, force: true })
process.exit(answer === null ? 0 : 1)
