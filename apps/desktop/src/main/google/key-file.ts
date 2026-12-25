import { open } from 'node:fs/promises'
import { isObject } from '@photobook/core'
import type { GoogleKeyFile } from '../../shared/google.ts'
import type { Client } from './sign-in.ts'

type Refusal = Exclude<GoogleKeyFile, 'both' | 'notProtected'>

const largest = 16 * 1024

export const looksLikeId = (id: unknown): id is string =>
  typeof id === 'string' && /^\d+-\w+\.apps\.googleusercontent\.com$/.test(id)
export const looksLikeSecret = (secret: unknown): secret is string =>
  typeof secret === 'string' && /^(?:GOCSPX-[\w-]{20,100}|[\w-]{24})$/.test(secret)

export function clientOf(text: string): Client | Refusal {
  let file: unknown
  try {
    file = JSON.parse(text.trim())
  } catch {
    return 'otherFile'
  }
  if (!isObject(file)) return 'otherFile'
  if (file.type === 'service_account') return 'service'
  const [kind, ...others] = Object.keys(file)
  if (others.length) return 'otherFile'
  if (kind === 'web') return 'web'
  const { installed } = file
  if (!isObject(installed) || !looksLikeId(installed.client_id)) return 'otherFile'
  const { client_id: id, client_secret: secret } = installed
  if (secret === undefined) return 'noSecret'
  return looksLikeSecret(secret) ? { id, secret } : 'otherFile'
}

export async function readKeyFile(path: string): Promise<Client | Refusal> {
  try {
    const file = await open(path)
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(largest + 1), 0, largest + 1, 0)
      if (bytesRead > largest) return 'tooLarge'
      return clientOf(buffer.toString('utf8', 0, bytesRead))
    } finally {
      await file.close()
    }
  } catch {
    return 'unreadable'
  }
}
