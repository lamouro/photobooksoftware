import type { PhotoStore } from './photo-store.ts'

export function copyPhotos(
  from: PhotoStore | undefined,
  to: PhotoStore,
  fingerprints: string[],
): string[] {
  return fingerprints.filter((fingerprint) => {
    const thumbnail = from?.read(fingerprint, 'thumbnail')
    const preview = from?.read(fingerprint, 'preview')
    if (!thumbnail || !preview) return true
    const original = from?.read(fingerprint, 'original')
    to.put(fingerprint, { thumbnail, preview, ...(original && { original }) })
    return false
  })
}
