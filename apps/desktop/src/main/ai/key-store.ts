import { rmSync } from 'node:fs'
import { isShape, isText } from '@photobook/core'
import type { PastedKey } from '../../shared/ai.ts'
import { readJson, writeJson } from '../json-file.ts'

export type Vault = {
  isAsyncEncryptionAvailable: () => Promise<boolean>
  encryptStringAsync: (text: string) => Promise<Buffer>
  decryptStringAsync: (encrypted: Buffer) => Promise<{ result: string; shouldReEncrypt: boolean }>
}

const isStored = isShape({ encrypted: isText(10_000), end: isText(4) })
const looksLikeKey = /^sk-ant-[\w-]{20,400}$/

export class KeyStore {
  private readonly path: string
  private readonly vault: Vault

  constructor(path: string, vault: Vault) {
    this.path = path
    this.vault = vault
  }

  private get stored() {
    const stored = readJson(this.path)
    return isStored(stored) ? stored : null
  }

  get end(): string | null {
    return this.stored?.end ?? null
  }

  async put(pasted: string): Promise<PastedKey> {
    const key = pasted.trim()
    if (!looksLikeKey.test(key)) return 'notAKey'
    try {
      if (!(await this.vault.isAsyncEncryptionAvailable())) return 'notProtected'
      const encrypted = await this.vault.encryptStringAsync(key)
      writeJson(this.path, { encrypted: encrypted.toString('base64'), end: key.slice(-4) })
      return 'stored'
    } catch {
      return 'notProtected'
    }
  }

  async read(): Promise<string | null> {
    const { stored } = this
    if (!stored) return null
    try {
      const { result, shouldReEncrypt } = await this.vault.decryptStringAsync(
        Buffer.from(stored.encrypted, 'base64'),
      )
      if (shouldReEncrypt) await this.put(result)
      return result
    } catch {
      return null
    }
  }

  remove(): void {
    rmSync(this.path, { force: true })
  }
}
