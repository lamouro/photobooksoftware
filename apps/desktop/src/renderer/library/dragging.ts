import type { DragEvent } from 'react'
import type { Id } from '@photobook/core'

const photoDragType = 'application/x-photobook-photos'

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
