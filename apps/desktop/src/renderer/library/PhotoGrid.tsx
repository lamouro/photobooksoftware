import { type KeyboardEvent, type Ref, useImperativeHandle } from 'react'
import type { Id, Photo } from '@photobook/core'
import { useBook } from '../book/BookContext.ts'
import { text } from '../text.ts'
import { PhotoTile, tileId, type TileActions } from './PhotoTile.tsx'
import { useRows } from './useRows.ts'

export type GridHandle = { columns: number; reveal: (index: number) => void; focus: () => void }
type Props = TileActions & {
  handle: Ref<GridHandle>
  photos: Photo[]
  uses: ReadonlyMap<Id, Id[]>
  selected: ReadonlySet<Id>
  active: Id | null
  onKeyDown: (event: KeyboardEvent) => void
}

export function PhotoGrid(props: Props) {
  const { handle, photos, uses, selected, active, onKeyDown, ...actions } = props
  const { sessionId, sources } = useBook()
  const { scroller, inner, columns, from, to, measure, reveal } = useRows(photos.length)
  useImperativeHandle(handle, () => ({
    columns,
    reveal,
    focus: () => scroller.current?.focus(),
  }))
  return (
    <div
      ref={scroller}
      role="listbox"
      aria-label={text.photoCount(photos.length)}
      aria-multiselectable
      aria-activedescendant={active ? tileId(active) : undefined}
      tabIndex={0}
      className="photo-grid"
      onKeyDown={onKeyDown}
      onScroll={measure}
    >
      <div ref={inner} role="presentation" className="photo-rows">
        {photos.slice(from, to).map((photo, index) => (
          <PhotoTile
            key={photo.id}
            photo={photo}
            position={from + index + 1}
            total={photos.length}
            sessionId={sessionId}
            uses={uses.get(photo.id)?.length ?? 0}
            selected={selected.has(photo.id)}
            active={photo.id === active}
            missing={sources.missing.has(photo.id)}
            changed={sources.changed.has(photo.id)}
            {...actions}
          />
        ))}
      </div>
    </div>
  )
}
