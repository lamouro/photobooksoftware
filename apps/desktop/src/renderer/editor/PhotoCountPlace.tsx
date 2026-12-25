import { spreadPages } from '@photobook/core'
import { redoSpread, shufflePhotos, trayOf } from '@photobook/layouts'
import { RefreshCw, Shuffle } from 'lucide-react'
import { useRef } from 'react'
import { IconButton } from '../ui/IconButton.tsx'
import type { Desk } from './design/desk.ts'
import { text } from './design/text.ts'

export function PhotoCountPlace({ desk }: { desk: Desk }) {
  const { book, page, spread, readOnly, commit } = desk
  const turn = useRef(0)
  const pages = spreadPages(spread)
  const placed = pages.flatMap(({ objects }) =>
    objects.flatMap((object) => (object.kind === 'photo' && object.photoId) || []),
  )
  const waiting = trayOf(
    book,
    pages.map(({ id }) => id),
  )
  const count = new Set([...placed, ...waiting]).size
  const isFixed = readOnly || page.locked || page.kind === 'cover'
  return (
    <>
      <IconButton
        icon={RefreshCw}
        label={text.redo}
        words={text.redo}
        disabled={isFixed || !count}
        onClick={() => {
          commit(redoSpread(book, page.id, turn.current), text.steps.redo)
          turn.current += 1
        }}
      />
      <IconButton
        icon={Shuffle}
        label={text.shuffle}
        words={text.shuffle}
        disabled={isFixed || count < 2}
        onClick={() => commit(shufflePhotos(book, page.id), text.steps.shuffle)}
      />
    </>
  )
}
