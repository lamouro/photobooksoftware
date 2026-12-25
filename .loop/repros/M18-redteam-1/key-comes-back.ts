import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { KeyStore } from '../../../apps/desktop/src/main/ai/key-store.ts'

const folder = mkdtempSync(join(tmpdir(), 'key-'))
const path = join(folder, 'key.json')
const madeUpKey = ['sk', 'ant', 'made-up-for-tests-only-0000-wxyz'].join('-')
let open = (_value: { result: string; shouldReEncrypt: boolean }) => {}
const keys = new KeyStore(path, {
  isAsyncEncryptionAvailable: () => Promise.resolve(true),
  encryptStringAsync: (text) => Promise.resolve(Buffer.from(text).reverse()),
  decryptStringAsync: () => new Promise((done) => { open = done }),
})
await keys.put(madeUpKey)
const reading = keys.read()
keys.remove()
const isGone = !existsSync(path)
open({ result: madeUpKey, shouldReEncrypt: true })
await reading
const isBack = existsSync(path)
rmSync(folder, { recursive: true, force: true })
console.log({ isGone, isBack })
process.exit(isBack ? 1 : 0)
