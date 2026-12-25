import { existsSync, mkdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { product, shorten } from '@photobook/core'

export const nameOf = (path: string): string => basename(path, product.bookExtension)

export function fileNameFor(title: string): string {
  const words = title.replace(/[<>:"/\\|?*\p{Cc}\p{Cs}]+/gu, ' ').trim()
  const name = shorten(words, 100).replace(/[. ]+$/, '')
  return /^(?:con|prn|aux|nul|com\d|lpt\d)?(?:\..*)?$/i.test(name) ? `Book ${name}`.trim() : name
}

export function freePath(folder: string, name: string): string {
  mkdirSync(folder, { recursive: true })
  for (let count = 1; ; count += 1) {
    const numbered = count > 1 ? `${name} (${count})` : name
    const path = join(folder, numbered + product.bookExtension)
    if (!existsSync(path)) return path
  }
}
