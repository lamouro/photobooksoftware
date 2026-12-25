import { FileQuestion, Heart, Star } from 'lucide-react'
import { type DragEvent, memo, type MouseEvent } from 'react'
import type { Id, Photo } from '@photobook/core'
import { photoAddress } from '../book/address.ts'
import { placed } from '../editor/text/elements.ts'
import { text } from '../text.ts'
import { isTooSmall } from './select.ts'
import type { Place } from './place-photos.ts'

export type TileActions = {
  onPick: (id: Id, event: MouseEvent) => void
  onOpen: (id: Id) => void
  onDrag: (id: Id, event: DragEvent) => void
  onShowUse: (id: Id) => void
}
type Props = TileActions &
  Place & {
    photo: Photo
    position: number
    total: number
    sessionId: Id
    uses: number
    selected: boolean
    active: boolean
    missing: boolean
    changed: boolean
  }

export const tileId = (id: Id) => `photo-${id}`

function marksOf({ photo, missing, changed }: Pick<Props, 'photo' | 'missing' | 'changed'>) {
  return [
    ...(missing ? [text.cannotFind] : []),
    ...(changed ? [text.changedFile] : []),
    ...(isTooSmall(photo) ? [text.tooSmall] : []),
    ...(photo.fromRawPreview ? [text.rawPreview] : []),
    ...(photo.hidden ? [text.hidden] : []),
  ]
}

export const PhotoTile = memo(function PhotoTile(props: Props) {
  const { photo, sessionId, uses, selected, active, missing, onPick, onOpen, onDrag, onShowUse } =
    props
  const { id, name, favorite, rating } = photo
  const { x, y, width, height } = props
  const [mark] = marksOf(props)
  const label = [
    name,
    ...(favorite ? [text.favorite] : []),
    ...(rating ? [text.stars(rating)] : []),
    ...(uses ? [text.usedTimes(uses)] : []),
    ...marksOf(props),
  ].join(', ')
  return (
    <div
      ref={placed({ left: x, top: y, width, height })}
      id={tileId(id)}
      role="option"
      tabIndex={-1}
      aria-posinset={props.position}
      aria-setsize={props.total}
      aria-selected={selected}
      aria-label={label}
      title={name}
      className={active ? 'photo-tile photo-active' : 'photo-tile'}
      draggable
      onClick={(event) => {
        if ((event.target as Element).closest('.photo-uses')) onShowUse(id)
        else onPick(id, event)
      }}
      onDoubleClick={() => onOpen(id)}
      onKeyDown={() => {}}
      onDragStart={(event) => onDrag(id, event)}
    >
      <img
        src={photoAddress(sessionId, photo, 'thumbnail')}
        alt=""
        decoding="async"
        draggable={false}
      />
      <span aria-hidden className="photo-facts">
        {favorite && <Heart aria-hidden className="photo-icon photo-favorite" />}
        {rating > 0 && (
          <>
            <Star aria-hidden className="photo-icon" />
            {rating}
          </>
        )}
      </span>
      {uses > 0 && (
        <span aria-hidden className="photo-uses" title={text.timesUsed(uses)}>
          {uses}
        </span>
      )}
      {mark && (
        <span className="photo-mark" title={mark}>
          {missing && <FileQuestion aria-hidden className="photo-icon" />}
          <span>{mark}</span>
        </span>
      )}
    </div>
  )
})
