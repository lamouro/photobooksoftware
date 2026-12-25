import type { DragEvent } from 'react'
import type { Id } from '@photobook/core'

export const photoDragType = 'application/x-photobook-photos'

export function draggedPhotos({ dataTransfer }: DragEvent): Id[] {
  const ids = dataTransfer.getData(photoDragType)
  return ids ? ids.split(' ') : []
}
