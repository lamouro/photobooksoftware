import { allPages, type Book, bounds, isLinked, pageLeft, type View } from '@photobook/core'
import { CircleAlert } from 'lucide-react'
import { useState, useSyncExternalStore } from 'react'
import { Button } from '../../ui/Button.tsx'
import type { Live, Preview } from '../preview.ts'
import { placed } from './elements.ts'
import { keepFocus } from './LookFields.tsx'
import { noticesFor } from './problems.ts'
import type { Typing } from './useTyping.ts'
import { words } from './words.ts'
import './text.css'

type Props = {
  book: Book
  typing: Typing
  view: View
  live: Live<Preview | null>
  size: { width: number; height: number }
  onShrink: () => boolean
  onGrow: () => void
  onGoOn: () => void
  onAddPages: () => void
}

const [gap, tallest, width] = [8, 200, 300]

export function TextBar({ book, typing, view, live, size, ...props }: Props) {
  const { box, layout } = typing
  const isDragging = useSyncExternalStore(live.subscribe, live.get) !== null
  const [failedAt, setFailedAt] = useState<unknown>(null)
  const page = allPages(book).find(({ objects }) => objects.some(({ id }) => id === box?.id))
  const notices = noticesFor(layout).filter(({ isBad }) => isBad)
  if (isDragging || !box || !page || box.locked || (!layout?.overflow && !notices.length))
    return null
  const { x, y, height } = bounds(box)
  const left = view.x + (x + pageLeft(book, page)) * view.scale
  const top = view.y + (y + height) * view.scale + gap
  const story = book.stories[box.storyId]
  const isOnPage = page.kind === 'page'
  const canShrink = !isLinked(book, box.storyId)
  return (
    <div
      className="text-bar"
      role="status"
      ref={placed({
        left: Math.max(gap, Math.min(left, size.width - width - gap)),
        top: Math.max(gap, Math.min(top, size.height - tallest - gap)),
      })}
    >
      {layout?.overflow && (
        <>
          <p>
            <CircleAlert aria-hidden className="icon" />
            {failedAt === story ? words.tooLong : words.overflow}
          </p>
          <div className="buttons">
            {canShrink && (
              <Button {...keepFocus} onClick={() => setFailedAt(props.onShrink() ? null : story)}>
                {words.shrink}
              </Button>
            )}
            <Button {...keepFocus} onClick={props.onGrow}>
              {words.grow}
            </Button>
            {isOnPage && (
              <Button {...keepFocus} onClick={props.onGoOn}>
                {words.goOn}
              </Button>
            )}
            {isOnPage && !story?.addsPages && (
              <Button {...keepFocus} onClick={props.onAddPages}>
                {words.addPages}
              </Button>
            )}
          </div>
        </>
      )}
      {notices.map(({ message }) => (
        <p key={message}>
          <CircleAlert aria-hidden className="icon" />
          {message}
        </p>
      ))}
    </div>
  )
}
