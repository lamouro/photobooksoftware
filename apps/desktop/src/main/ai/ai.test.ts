import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Suggestion } from '@photobook/ai'
import { expect, test } from 'vitest'
import { temporaryFolder } from '../../../tests/books/testing.ts'
import { AiStore } from './ai-store.ts'
import { KeyStore, type Vault } from './key-store.ts'

const madeUpKey = ['sk', 'ant', 'made-up-for-tests-only-0000-wxyz'].join('-')

const flipped = (bytes: Buffer): Buffer => Buffer.from(bytes.map((byte) => byte ^ 0x5a))
const vault = (changes: Partial<Vault> = {}): Vault => ({
  isAsyncEncryptionAvailable: () => Promise.resolve(true),
  encryptStringAsync: (text) => Promise.resolve(flipped(Buffer.from(text))),
  decryptStringAsync: (encrypted) =>
    Promise.resolve({ result: flipped(encrypted).toString(), shouldReEncrypt: false }),
  ...changes,
})
const keyFile = () => join(temporaryFolder(), 'AI', 'key.json')

test('a key is kept only encrypted, with its last four characters', async () => {
  const path = keyFile()
  const keys = new KeyStore(path, vault())
  expect(keys.end).toBeNull()
  expect(await keys.read()).toBeNull()
  expect(await keys.put(` ${madeUpKey}\n`)).toBe('stored')
  expect(keys.end).toBe('wxyz')
  expect(await new KeyStore(path, vault()).read()).toBe(madeUpKey)
  for (const file of globSync('**/*', { cwd: join(path, '..') })) {
    expect(readFileSync(join(path, '..', file), 'utf8')).not.toContain(madeUpKey.slice(0, 20))
  }
  keys.remove()
  expect(existsSync(path)).toBe(false)
  expect(keys.end).toBeNull()
})

test('nothing is kept when the text is no key or cannot be encrypted', async () => {
  const path = keyFile()
  for (const text of ['', 'hello', 'sk-ant-', `${madeUpKey} and more`]) {
    expect(await new KeyStore(path, vault()).put(text)).toBe('notAKey')
  }
  const closed = vault({ isAsyncEncryptionAvailable: () => Promise.resolve(false) })
  expect(await new KeyStore(path, closed).put(madeUpKey)).toBe('notProtected')
  const broken = vault({ encryptStringAsync: () => Promise.reject(new Error('No')) })
  expect(await new KeyStore(path, broken).put(madeUpKey)).toBe('notProtected')
  expect(existsSync(path)).toBe(false)
})

test('a key from another account reads as no key, and an old one is encrypted again', async () => {
  const path = keyFile()
  await new KeyStore(path, vault()).put(madeUpKey)
  const foreign = vault({ decryptStringAsync: () => Promise.reject(new Error('No')) })
  expect(await new KeyStore(path, foreign).read()).toBeNull()
  const before = readFileSync(path, 'utf8')
  const renewing = vault({
    encryptStringAsync: () => Promise.resolve(Buffer.from('new')),
    decryptStringAsync: () => Promise.resolve({ result: madeUpKey, shouldReEncrypt: true }),
  })
  expect(await new KeyStore(path, renewing).read()).toBe(madeUpKey)
  expect(readFileSync(path, 'utf8')).not.toBe(before)
})

test('a key removed or replaced while the old one is being handled stays that way', async () => {
  const other = `${madeUpKey}-second`
  for (const next of [null, other]) {
    const path = keyFile()
    const opened = Promise.withResolvers<{ result: string; shouldReEncrypt: boolean }>()
    let isWaiting = true
    const usual = vault()
    const keys = new KeyStore(path, {
      ...usual,
      decryptStringAsync: (encrypted) => {
        if (!isWaiting) return usual.decryptStringAsync(encrypted)
        isWaiting = false
        return opened.promise
      },
    })
    await keys.put(madeUpKey)
    const reading = keys.read()
    if (next) await keys.put(next)
    else keys.remove()
    opened.resolve({ result: madeUpKey, shouldReEncrypt: true })
    expect(await reading).toBe(next)
    expect(await keys.read()).toBe(next)
    expect(existsSync(path)).toBe(next !== null)
  }
  const path = keyFile()
  const keys = new KeyStore(path, vault())
  const putting = keys.put(madeUpKey)
  keys.remove()
  await putting
  expect(existsSync(path)).toBe(false)
})

test('choices start with the plan and survive a damaged file', () => {
  const folder = temporaryFolder()
  const store = new AiStore(folder)
  const first = { model: 'claude-opus-5-6', limit: 5, hasAgreed: false }
  expect(store.choices).toEqual(first)
  store.change({ limit: null })
  store.change({ model: 'claude-haiku-5-5' })
  expect(new AiStore(folder).choices).toEqual({
    model: 'claude-haiku-5-5',
    limit: null,
    hasAgreed: false,
  })
  writeFileSync(join(folder, 'choices.json'), '{"model": "other", "limit": -1, "hasAgreed": true}')
  expect(store.choices).toEqual({ ...first, hasAgreed: true })
  writeFileSync(join(folder, 'choices.json'), '{"mod')
  expect(store.choices).toEqual(first)
})

test('spending adds up for each book and each month', () => {
  const folder = temporaryFolder()
  let today = new Date(2026, 11, 31)
  const store = new AiStore(folder, () => today)
  store.spend(0.5, 'one')
  store.spend(0.25, 'two')
  store.spend(0.125)
  expect([store.spentOn('one'), store.spentOn('two'), store.spentThisMonth]).toEqual([
    0.5, 0.25, 0.875,
  ])
  today = new Date(2027, 0, 1)
  store.spend(1, 'one')
  expect([store.spentOn('one'), store.spentThisMonth]).toEqual([1.5, 1])
})

test('finished captions are found again only for the same wording', () => {
  const folder = temporaryFolder()
  const store = new AiStore(folder)
  const wordings = new Map([
    ['a', 'warm'],
    ['b', 'warm'],
  ])
  const options = [{ text: 'By the lake', check: false }]
  const found: Suggestion[] = [{ kind: 'caption', photoId: 'a', options }]
  store.saveCaptions('book', wordings, found)
  store.saveCaptions('book', wordings, [{ kind: 'caption', photoId: 'b', options }])
  expect(new AiStore(folder).captions('book', wordings).map(({ photoId }) => photoId)).toEqual([
    'a',
    'b',
  ])
  expect(store.captions('book', new Map([['a', 'plain']]))).toEqual([])
  expect(store.captions('other', wordings)).toEqual([])
})
