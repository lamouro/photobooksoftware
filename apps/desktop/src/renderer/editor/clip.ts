import { type Clip, type Id, isClip, isId } from '@photobook/core'

export const clipType = 'application/x-photobook-objects'

export function readClip(words: string): { sessionId: Id | null; clip: Clip } | null {
  try {
    const { sessionId, clip } = JSON.parse(words) as Record<string, unknown>
    return isClip(clip) ? { sessionId: isId(sessionId) ? sessionId : null, clip } : null
  } catch {
    return null
  }
}
