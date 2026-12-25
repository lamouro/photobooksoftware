import { join, sep } from 'node:path'

export const origin = 'app://photobook'

export function fileFor(root: string, url: string): string | undefined {
  const { host, pathname } = new URL(url)
  let path: string
  try {
    path = decodeURIComponent(pathname)
  } catch {
    return undefined
  }
  const file = join(root, path)
  return host === 'photobook' && !path.includes('\0') && file.startsWith(root + sep)
    ? file
    : undefined
}

export function isLocal(url: string): boolean {
  return url.startsWith(`${origin}/`)
}
