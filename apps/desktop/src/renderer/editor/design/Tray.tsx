import { type Id, spreadPages } from '@photobook/core'
import { takeFromTray, trayOf } from '@photobook/layouts'
import { X } from 'lucide-react'
import { photoAddress } from '../../book/address.ts'
import { dragPhotos } from '../../library/dragging.ts'
import { IconButton } from '../../ui/IconButton.tsx'
import type { Desk } from './desk.ts'
import './design.css'
import { text } from './text.ts'

type Props = { desk: Desk; onPlace: (photoIds: Id[]) => void }

export function Tray({ desk, onPlace }: Props) {
  const { book, spread, sessionId, readOnly, commit } = desk
  const pageIds = spreadPages(spread).map(({ id }) => id)
  const photos = trayOf(book, pageIds).flatMap((id) => book.photos[id] ?? [])
  if (!photos.length) return null
  return (
    <section className="tray" aria-label={text.tray}>
      <div>
        <strong>{text.tray}</strong>
        <p className="hint">{text.trayHelp}</p>
      </div>
      <ul>
        {photos.map((photo) => (
          <li key={photo.id}>
            <button
              type="button"
              aria-label={text.placeFromTray(photo.name)}
              title={photo.name}
              disabled={readOnly}
              draggable
              onDragStart={(event) => dragPhotos(event, [photo.id])}
              onClick={() => onPlace([photo.id])}
            >
              <img alt="" src={photoAddress(sessionId, photo, 'thumbnail')} draggable={false} />
            </button>
            <IconButton
              icon={X}
              label={text.removeFromTray(photo.name)}
              disabled={readOnly}
              onClick={() => commit(takeFromTray(book, pageIds, photo.id), text.steps.tray)}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}
