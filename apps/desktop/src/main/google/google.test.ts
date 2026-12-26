import { globSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import sharp from 'sharp'
import { beforeAll, expect, onTestFinished, test } from 'vitest'
import type { GoogleStage } from '../../../src/shared/google.ts'
import type { ImportSummary } from '../../../src/shared/photos.ts'
import { temporaryFolder } from '../../../tests/books/testing.ts'
import { client, type Picked, startStandIn } from '../../../tests/google/stand-in.ts'
import type { Vault } from '../sealed.ts'
import { Account } from './account.ts'
import { Adding } from './adding.ts'
import type { Net } from './net.ts'
import { signIn } from './sign-in.ts'

const flipped = (bytes: Buffer): Buffer => Buffer.from(bytes.map((byte) => byte ^ 0x5a))
const vault: Vault = {
  isAsyncEncryptionAvailable: () => Promise.resolve(true),
  encryptStringAsync: (text) => Promise.resolve(flipped(Buffer.from(text))),
  decryptStringAsync: (encrypted) =>
    Promise.resolve({ result: flipped(encrypted).toString(), shouldReEncrypt: false }),
}
let bytes: Buffer
beforeAll(async () => {
  bytes = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#a53' } })
    .jpeg()
    .toBuffer()
})
const picked = (count: number): Picked[] =>
  Array.from({ length: count }, (_, index) => ({ name: `IMG_${index}.jpg`, bytes }))

async function setUp(photos: Picked[], changes: Partial<Net> = {}, hasKey = true, safe = vault) {
  const google = await startStandIn(photos)
  onTestFinished(google.close)
  const folder = temporaryFolder()
  const waits: number[] = []
  const net: Net = {
    fetch: google.fetch,
    sleep: (time, signal) => {
      waits.push(time)
      return setTimeout(Math.min(time, 5_000 / 100), undefined, { signal })
    },
    open: (address) => google.visit(address),
    isOffline: () => false,
    ...changes,
  }
  const account = new Account(join(folder, 'Google'), safe, net)
  if (hasKey) await account.paste(JSON.stringify({ installed: toFile(client) }))
  const adding = new Adding(account, net, join(folder, 'Unpacked'))
  const added: { name: string; side: string; bytes: number }[] = []
  const stages: GoogleStage[] = []
  const run = (signal = new AbortController().signal, onBatch = () => {}) =>
    adding.run({
      bookId: 'book',
      signal,
      onStage: (stage) => stages.push(stage),
      onProgress: () => {},
      add: async (paths) => {
        for (const path of paths) {
          added.push({
            name: path.split(/[\\/]/).at(-1) ?? '',
            side: readFileSync(`${path}.json`, 'utf8'),
            bytes: statSync(path).size,
          })
        }
        onBatch()
        return { ...nothing, added: paths.length }
      },
    })
  return { google, folder, account, adding, added, stages, waits, net, run }
}
const toFile = ({ id, secret }: typeof client) => ({ client_id: id, client_secret: secret })
const nothing: ImportSummary = {
  added: 0,
  duplicates: 0,
  skipped: [],
  cancelled: 0,
  failure: null,
  photoIds: [],
  albums: [],
  sentIds: [],
  lastPhotos: [],
}
type Desk = Awaited<ReturnType<typeof setUp>>
const names = ({ added }: Desk) =>
  added.map(({ name }) => name).toSorted((a, b) => a.localeCompare(b, 'en', { numeric: true }))
const wanted = (count: number) => picked(count).map(({ name }) => name)
const left = ({ folder }: Desk) => readdirSync(join(folder, 'Unpacked'))

const signal = () => new AbortController().signal

test('a normal run signs in once, asks only for picked photos, and cleans up', async () => {
  const desk = await setUp([
    ...picked(30),
    { name: 'clip.mp4', bytes, type: 'VIDEO' },
    { name: '../../gone?.jpg', bytes, isGone: true },
  ])
  const { google, run, stages } = desk
  const { problem, summary } = await run()
  expect(problem).toBeNull()
  expect(summary).toMatchObject({
    added: 30,
    skipped: [
      { name: 'clip.mp4', reason: 'video' },
      { name: '../../gone?.jpg', reason: 'unreadable' },
    ],
  })
  expect(names(desk)).toEqual(wanted(30))
  expect(desk.added[0]?.side).toBe('{"photoTakenTime":{"timestamp":"1588748889"}}')
  expect(stages).toEqual(['signIn', 'choose', 'download'])
  expect(google.sessions.size).toBe(0)
  expect(left(desk)).toEqual([])

  const asked = new URL(google.opened[0] ?? '')
  expect(asked.origin + asked.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
  expect(Object.fromEntries(asked.searchParams)).toEqual({
    client_id: client.id,
    redirect_uri: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+$/),
    response_type: 'code',
    scope: 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly',
    state: expect.stringMatching(/^[\w-]{43}$/),
    code_challenge: expect.stringMatching(/^[\w-]{43}$/),
    code_challenge_method: 'S256',
  })
  expect((await run()).problem).toBeNull()
  expect(stages.slice(3)).toEqual(['choose', 'download'])
})

test('closing the browser early stops at the time Google gives, and one press continues', async () => {
  const desk = await setUp(picked(3))
  await desk.adding.test(new AbortController().signal)
  Object.assign(desk.google.plan, { browser: 'closed', timeout: '0.2s' })
  expect((await desk.run()).problem).toBe('closedEarly')
  expect(desk.google.sessions.size).toBe(1)
  const [address] = desk.google.opened.slice(-1)
  Object.assign(desk.google.plan, { browser: 'finish', timeout: '1800s' })
  expect(await desk.run()).toMatchObject({ problem: null, summary: { added: 3 } })
  expect(desk.google.opened.at(-1)).toBe(address)
})

test('photos chosen after the wait ended are found without opening the browser again', async () => {
  const desk = await setUp(picked(3))
  await desk.adding.test(new AbortController().signal)
  Object.assign(desk.google.plan, { browser: 'closed', timeout: '0s' })
  expect((await desk.run()).problem).toBe('closedEarly')
  for (const session of desk.google.sessions.values()) session.isPicked = true
  const before = desk.google.opened.length
  expect((await desk.run()).summary.added).toBe(3)
  expect(desk.google.opened).toHaveLength(before)
})

test('the app asks as often as Google says', async () => {
  const desk = await setUp(picked(1))
  Object.assign(desk.google.plan, { browser: 'finish', interval: '7.5s' })
  await desk.run()
  expect(desk.waits).toContain(7500)
})

test('links that expire half way are renewed, and every photo arrives once', async () => {
  const desk = await setUp(picked(40))
  desk.google.plan.linksUsable = 15
  expect(await desk.run()).toMatchObject({ problem: null, summary: { added: 40, skipped: [] } })
  expect(names(desk)).toEqual(wanted(40))
})

test('an access token that ends in the middle is renewed without a word', async () => {
  const desk = await setUp(picked(30))
  const result = await desk.run(undefined, desk.google.endAccess)
  expect(result).toMatchObject({ problem: null, summary: { added: 30 } })
})

test('an expired sign-in asks to sign in again and then carries on', async () => {
  const desk = await setUp(picked(2))
  await desk.run()
  desk.google.endSignIn()
  const later = new Adding(
    new Account(join(desk.folder, 'Google'), vault, desk.net),
    desk.net,
    join(desk.folder, 'Unpacked'),
  )
  expect(await later.test(new AbortController().signal)).toBe('signInEnded')
  expect((await desk.account.state()).isSignedIn).toBe(false)
  expect((await desk.run()).problem).toBeNull()
})

async function whileWaiting(work: (desk: Desk) => Promise<unknown>) {
  const visit = Promise.withResolvers<void>()
  const opened = Promise.withResolvers<void>()
  const desk = await setUp(picked(1), {
    open: async (address) => {
      opened.resolve()
      await visit.promise
      await desk.google.visit(address)
    },
  })
  const waiting = desk.adding.test(signal())
  await opened.promise
  await work(desk)
  visit.resolve()
  expect(await waiting).toBe('signInEnded')
  return desk
}
const otherKey = JSON.stringify({
  installed: toFile({ ...client, id: `9${client.id}` }),
})

test('a sign-in that finishes after its key was replaced or removed is not kept', async () => {
  const replaced = await whileWaiting(({ account }) => account.paste(otherKey))
  expect(await replaced.account.state()).toMatchObject({ hasSecret: true, isSignedIn: false })
  const removed = await whileWaiting(({ account }) => account.removeKey(signal()))
  expect(await removed.account.state()).toMatchObject({ idEnd: null, isSignedIn: false })
})

test('a renewal or a refusal for an old key leaves the new sign-in alone', async () => {
  let held: { asked: () => void; answer: Promise<void> } | null = null
  const desk = await setUp(picked(1), {
    fetch: async (input, init) => {
      if (!held) return desk.google.fetch(input, init)
      const { asked, answer } = held
      held = null
      asked()
      await answer
      return Response.json({ error: 'invalid_grant' }, { status: 400 })
    },
  })
  const { account } = desk
  await account.signIn(signal())
  const old = await account.token()
  const asked = Promise.withResolvers<void>()
  const answer = Promise.withResolvers<void>()
  held = { asked: asked.resolve, answer: answer.promise }
  const renewal = account.token(old).catch((error: unknown) => error)
  await asked.promise
  await account.paste(otherKey)
  await account.paste(JSON.stringify({ installed: toFile(client) }))
  await account.signIn(signal())
  answer.resolve()
  expect(await renewal).toMatchObject({ problem: 'signInEnded' })
  expect(() => account.end(old)).toThrow('revoked')
  expect((await account.state()).isSignedIn).toBe(true)
  expect(await account.token()).not.toBe(old)
})

test('access taken away during a download keeps what arrived and has its own answer', async () => {
  const desk = await setUp(picked(30))
  const first = await desk.run(undefined, () => {
    desk.google.plan.revokeOnDownload = true
  })
  expect(first).toMatchObject({ problem: 'revoked', summary: { added: 24 } })
  desk.google.plan.revokeOnDownload = false
  expect(await desk.run()).toMatchObject({ problem: null, summary: { added: 6 } })
  expect(names(desk)).toEqual(wanted(30))
})

test('a slow photo does not hide that access was taken away', async () => {
  let isSlow = false
  const desk = await setUp(picked(30), {
    fetch: async (input, init) => {
      const reply = await desk.google.fetch(input, init)
      if (isSlow && new Request(input).url.endsWith('/24=d')) await setTimeout(100)
      return reply
    },
  })
  const { problem } = await desk.run(undefined, () => {
    isSlow = true
    desk.google.plan.revokeOnDownload = true
  })
  expect(problem).toBe('revoked')
})

test('a lost network keeps what arrived, and one press brings the rest', async () => {
  const desk = await setUp(picked(30))
  const first = await desk.run(undefined, () => {
    desk.google.plan.lostAfter = 3
  })
  expect(first).toMatchObject({ problem: 'noInternet', summary: { added: 27 } })
  desk.google.plan.lostAfter = Infinity
  const opened = desk.google.opened.length
  expect(await desk.run()).toMatchObject({ problem: null, summary: { added: 3 } })
  expect(desk.google.opened).toHaveLength(opened)
  expect(names(desk)).toEqual(wanted(30))
  expect(left(desk)).toEqual([])
})

test('a very long name does not stop the other photos', async () => {
  const long = `${'a'.repeat(260)}.jpg`
  const desk = await setUp([...picked(2), { name: long, bytes }])
  expect((await desk.run()).summary).toMatchObject({ added: 3, skipped: [], failure: null })
  const [kept] = names(desk).filter((name) => name.startsWith('a'))
  expect(kept).toMatch(/^a+\.jpg$/)
})

test('a failure on this PC keeps what arrived, and one press brings the rest', async () => {
  const desk = await setUp(picked(30))
  const unpackIn = join(desk.folder, 'Unpacked')
  let isBlocked = false
  const first = await desk.run(signal(), () => {
    if (isBlocked) return
    isBlocked = true
    queueMicrotask(() => {
      rmSync(unpackIn, { recursive: true })
      writeFileSync(unpackIn, '')
    })
  })
  expect(first).toMatchObject({ problem: null, summary: { added: 24, failure: 'failed' } })
  rmSync(unpackIn)
  expect(await desk.run()).toMatchObject({ problem: null, summary: { added: 6, failure: null } })
  expect(names(desk)).toEqual(wanted(30))
})

test('a short outage or a busy service is waited out', async () => {
  const desk = await setUp(picked(2))
  desk.google.plan.busy = 2
  expect((await desk.run()).problem).toBeNull()
  desk.google.plan.busy = 3
  expect((await desk.run()).problem).toBe('busy')
})

test.each([
  ['offline', { isOffline: () => true }],
  ['declined', {}],
  ['apiOff', {}],
] as const)('the test button names the problem: %s', async (problem, changes) => {
  const desk = await setUp([], changes)
  if (problem === 'declined') desk.google.plan.browser = 'declined'
  if (problem === 'apiOff') desk.google.plan.apiOff = true
  expect(await desk.adding.test(new AbortController().signal)).toBe(problem)
  if (problem === 'offline') expect([desk.google.opened, desk.google.seen]).toEqual([[], []])
})

test('a sign-in without the permission to read picked photos is not kept', async () => {
  const { google, adding, account } = await setUp([])
  google.plan.granted = 'openid'
  expect(await adding.test(signal())).toBe('declined')
  expect((await account.state()).isSignedIn).toBe(false)
})

test('a choice that Google closed is replaced by a new one', async () => {
  const desk = await setUp(picked(2))
  await desk.adding.test(signal())
  Object.assign(desk.google.plan, { browser: 'closed', timeout: '0s' })
  await desk.run()
  desk.google.sessions.clear()
  Object.assign(desk.google.plan, { browser: 'finish', timeout: '1800s' })
  expect(await desk.run()).toMatchObject({ problem: null, summary: { added: 2 } })
})

test('a wrong or missing key is named', async () => {
  const desk = await setUp([], {}, false)
  const check = () => desk.adding.test(new AbortController().signal)
  expect(await check()).toBe('noKey')
  expect(await desk.account.paste(client.id)).toBe('id')
  expect(await check()).toBe('noKey')
  expect(await desk.account.paste(['GOCSPX', 'some-other-made-up-secret'].join('-'))).toBe('secret')
  expect(await check()).toBe('wrongKey')
  expect(await desk.account.paste(client.secret)).toBe('secret')
  expect(await check()).toBeNull()
})

test('cancelling ends the session at Google and says nothing', async () => {
  const desk = await setUp(picked(30))
  const controller = new AbortController()
  const result = await desk.run(controller.signal, () => controller.abort())
  expect(result).toMatchObject({ problem: null, summary: { added: 24 } })
  expect(desk.google.sessions.size).toBe(0)
  expect(left(desk)).toEqual([])
})

test('what is pasted is checked, and another client signs the old one out', async () => {
  const { account, adding, google } = await setUp([])
  for (const text of ['', 'hello', '{}', '{"installed":{}}', '{"installed":null}', '[]'])
    expect(await account.paste(text)).toBe('neither')
  expect(await account.state()).toEqual({ idEnd: 'wxyz', hasSecret: true, isSignedIn: false })
  await adding.test(new AbortController().signal)
  expect((await account.state()).isSignedIn).toBe(true)
  expect(await account.paste(` ${client.id}\n`)).toBe('id')
  expect((await account.state()).isSignedIn).toBe(true)
  await account.paste('99-other.apps.googleusercontent.com')
  expect(await account.state()).toEqual({ idEnd: 'ther', hasSecret: false, isSignedIn: false })
  expect(google.opened).toHaveLength(1)
})

test('signing out deletes the sign-in and revokes it, and says when Google was not reached', async () => {
  const { account, adding, google } = await setUp([])
  await adding.test(signal())
  expect(await account.signOut(signal())).toBe(true)
  expect(google.seen.at(-1)?.address).toBe('https://oauth2.googleapis.com/revoke')
  expect((await account.state()).isSignedIn).toBe(false)
  await adding.test(signal())
  google.plan.lostAfter = 0
  expect(await account.signOut(signal())).toBe(false)
  expect((await account.state()).isSignedIn).toBe(false)
})

test('signing out never says that Google confirmed it when the stored sign-in cannot be read', async () => {
  let isLocked = false
  const lockable: Vault = {
    ...vault,
    decryptStringAsync: (encrypted) =>
      isLocked ? Promise.reject(new Error('locked')) : vault.decryptStringAsync(encrypted),
  }
  const { account, adding, folder, google, net } = await setUp([], {}, true, lockable)
  await adding.test(signal())
  isLocked = true
  const later = new Account(join(folder, 'Google'), lockable, net)
  expect(await later.signOut(signal())).toBe(false)
  expect(google.seen.some(({ address }) => address.endsWith('/revoke'))).toBe(false)
  expect((await later.state()).isSignedIn).toBe(false)
  expect(await later.signOut(signal())).toBe(true)
  isLocked = false
  await adding.test(signal())
  isLocked = true
  expect(await account.signOut(signal())).toBe(true)
  expect(google.seen.at(-1)?.address).toBe('https://oauth2.googleapis.com/revoke')
})

const other = { client_id: client.id, project_id: 'personal-mode-app' }
test.each([
  ['both', { installed: { ...toFile(client), ...other, redirect_uris: ['http://localhost'] } }],
  ['web', { web: toFile(client) }],
  ['service', { type: 'service_account', project_id: 'any', private_key: 'made-up' }],
  ['noSecret', { installed: other }],
  ['otherFile', { installed: toFile(client), web: toFile(client) }],
  ['otherFile', { installed: { ...toFile(client), client_id: 'someone@example.com' } }],
  ['otherFile', { installed: { ...toFile(client), client_secret: ['two', 'words'] } }],
  ['otherFile', { installed: null }],
  ['otherFile', []],
  ['otherFile', null],
  ['otherFile', '{"installed": {'],
  ['tooLarge', { installed: toFile(client), more: 'x'.repeat(16 * 1024) }],
])('a key file is taken or explained: %s', async (answer, content) => {
  const { account, adding, folder } = await setUp([], {}, false)
  const path = join(folder, 'key.json')
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content))
  expect(await account.takeFile(path)).toBe(answer)
  const isTaken = answer === 'both'
  expect(await adding.test(signal())).toBe(isTaken ? null : 'noKey')
  const kept = globSync('Google/*', { cwd: folder }).map((name) =>
    readFileSync(join(folder, name), 'utf8'),
  )
  expect(kept).toHaveLength(isTaken ? 2 : 0)
  for (const words of ['key.json', client.id, client.secret, 'personal-mode-app'])
    expect(kept.join('')).not.toContain(words)
})

test('a key file that cannot be opened keeps the key there was', async () => {
  const { account, folder } = await setUp([])
  expect(await account.takeFile(join(folder, 'gone.json'))).toBe('unreadable')
  expect(await account.takeFile(folder)).toBe('unreadable')
  expect(await account.takeFile('')).toBe('unreadable')
  expect(await account.state()).toMatchObject({ idEnd: 'wxyz', hasSecret: true })
})

test('nothing readable is left on the disk, and errors carry no secret', async () => {
  const { account, adding, folder, google } = await setUp([])
  await adding.test(new AbortController().signal)
  const refresh = google.seen.flatMap(({ body }) => new URLSearchParams(body).getAll('code'))
  const secrets = [client.secret, client.id, '1//', 'ya29.', ...refresh]
  for (const file of globSync('Google/*', { cwd: folder })) {
    const text = readFileSync(join(folder, file), 'utf8')
    for (const secret of secrets) expect(text).not.toContain(secret)
  }
  expect(readdirSync(join(folder, 'Google')).toSorted()).toEqual(['client.json', 'sign-in.json'])
  writeFileSync(join(folder, 'Google', 'sign-in.json'), 'broken')
  expect((await account.state()).isSignedIn).toBe(false)
})

test('nothing is kept when Windows cannot encrypt', async () => {
  const folder = temporaryFolder()
  const { net } = await setUp([])
  const closed = { ...vault, isAsyncEncryptionAvailable: () => Promise.resolve(false) }
  expect(await new Account(folder, closed, net).paste(client.id)).toBe('notProtected')
  expect(readdirSync(folder)).toEqual([])
})

test('only the answer to this very request is taken, and the local address closes after it', async () => {
  const { google, net } = await setUp([])
  let redirect = ''
  const tries: number[] = []
  const open = async (address: string) => {
    const query = new URL(address).searchParams
    redirect = query.get('redirect_uri') ?? ''
    const state = query.get('state') ?? ''
    for (const [path, init] of [
      ['/?code=planted&state=wrong', {}],
      ['/?code=planted', {}],
      [`/other?code=planted&state=${state}`, {}],
      [`/?code=planted&state=${state}`, { method: 'POST' }],
    ] as const) {
      tries.push((await fetch(redirect + path, init)).status)
    }
    await google.visit(address)
  }
  const tokens = await signIn(client, { ...net, open }, new AbortController().signal)
  expect(tries).toEqual([404, 404, 404, 404])
  expect(tokens.refresh).toMatch(/^1\/\//)
  await expect(fetch(redirect)).rejects.toThrow()
})
