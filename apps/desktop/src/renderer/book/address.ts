import type { Id, Photo } from '@photobook/core'

export const photoAddress = (
  sessionId: Id,
  { fingerprint }: Pick<Photo, 'fingerprint'>,
  kind: 'thumbnail' | 'preview',
): string => `/photos/${sessionId}/${fingerprint}/${kind}`
