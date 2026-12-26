import type { DragEvent } from 'react'
import { type Id, newId, type Point } from '@photobook/core'

const windowId = newId().toLowerCase()
const ownType = (name: string) => `application/x-photobook-${name}-${windowId}`
const photoDragType = ownType('photos')

type Dragging = Pick<DragEvent, 'dataTransfer'>

export function dragPhotos({ dataTransfer }: Dragging, ids: Id[]): void {
  dataTransfer.setData(photoDragType, ids.join(' '))
  dataTransfer.effectAllowed = 'copyMove'
}

export const hasPhotos = ({ dataTransfer }: Dragging): boolean =>
  dataTransfer.types.includes(photoDragType)

export const hasFiles = ({ dataTransfer }: Dragging): boolean =>
  dataTransfer.types.includes('Files')

export const draggedPhotos = ({ dataTransfer }: Dragging): Id[] =>
  dataTransfer.getData(photoDragType).split(' ').filter(Boolean)

export const spreadDragType = ownType('spread')

const useDragType = ownType('use')
type Use = (pageId: Id, at: Point) => void
let carried: Use | null = null

export function dragUse({ dataTransfer, currentTarget }: DragEvent, use: Use): void {
  carried = use
  const card = currentTarget.closest('label')
  if (card) dataTransfer.setDragImage(card, 0, 0)
  dataTransfer.setData(useDragType, '')
  dataTransfer.effectAllowed = 'copy'
}

export const hasUse = ({ dataTransfer }: Dragging): boolean =>
  dataTransfer.types.includes(useDragType)

export const dropUse: Use = (pageId, at) => {
  carried?.(pageId, at)
  carried = null
}
