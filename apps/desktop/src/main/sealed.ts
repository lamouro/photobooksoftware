import { rmSync } from 'node:fs'
import { isShape, isText } from '@photobook/core'
import { readJson, writeJson } from './json-file.ts'

export type Vault = {
  isAsyncEncryptionAvailable: () => Promise<boolean>
  encryptStringAsync: (text: string) => Promise<Buffer>
  decryptStringAsync: (encrypted: Buffer) => Promise<{ result: string; shouldReEncrypt: boolean }>
}

const isStored = isShape({ encrypted: isText(100_000), end: isText(4) })

export class Sealed {
  private readonly path: string
  private readonly vault: Vault
  private changes = 0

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

  async put(text: string, end: string): Promise<boolean> {
    const change = ++this.changes
    try {
      if (!(await this.vault.isAsyncEncryptionAvailable())) return false
      await this.write(text, end, change)
      return true
    } catch {
      return false
    }
  }

  private async write(text: string, end: string, change: number): Promise<void> {
    const encrypted = await this.vault.encryptStringAsync(text)
    if (change !== this.changes) return
    writeJson(this.path, { encrypted: encrypted.toString('base64'), end })
  }

  async read(): Promise<string | null> {
    const { stored, changes } = this
    if (!stored) return null
    try {
      const { result, shouldReEncrypt } = await this.vault.decryptStringAsync(
        Buffer.from(stored.encrypted, 'base64'),
      )
      if (shouldReEncrypt) await this.write(result, stored.end, changes).catch(() => {})
      return changes === this.changes ? result : await this.read()
    } catch {
      return null
    }
  }

  remove(): void {
    this.changes += 1
    rmSync(this.path, { force: true })
  }
}
