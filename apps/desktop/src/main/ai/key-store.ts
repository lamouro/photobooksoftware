import type { PastedKey } from '../../shared/ai.ts'
import { Sealed, type Vault } from '../sealed.ts'

export type { Vault }

const looksLikeKey = /^sk-ant-[\w-]{20,400}$/

export class KeyStore {
  private readonly file: Sealed

  constructor(path: string, vault: Vault) {
    this.file = new Sealed(path, vault)
  }

  get end(): string | null {
    return this.file.end
  }

  async put(pasted: string): Promise<PastedKey> {
    const key = pasted.trim()
    if (!looksLikeKey.test(key)) return 'notAKey'
    return (await this.file.put(key, key.slice(-4))) ? 'stored' : 'notProtected'
  }

  read(): Promise<string | null> {
    return this.file.read()
  }

  remove(): void {
    this.file.remove()
  }
}
