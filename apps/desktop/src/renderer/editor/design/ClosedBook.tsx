import { type Book, coverGeometry, coverSpread, type Id } from '@photobook/core'
import { useCallback, useEffect, useRef } from 'react'
import { toHex } from '../hex.ts'
import { ScenePicture, useStable } from '../pages/ScenePicture.tsx'
import { text } from './text.ts'

export function ClosedBook({ book, sessionId }: { book: Book; sessionId: Id }) {
  const scene = useStable({ book, spread: coverSpread(book) })
  const front = useCallback(() => ({ ...scene, part: 'front' as const }), [scene])
  const spine = useCallback(() => ({ ...scene, part: 'spine' as const }), [scene])
  const { panels } = coverGeometry(book)
  const { width, height } = panels.front
  const thickness = panels.spine.width
  const box = useRef<HTMLDivElement>(null)
  const inside = toHex(book.endpapers ?? { space: 'cmyk', c: 0, m: 0, y: 0, k: 0 })

  useEffect(() => {
    const style = box.current?.style
    style?.setProperty('--cover-shape', String(width / height))
    style?.setProperty('--cover-spine', String(thickness / height))
    style?.setProperty('--cover-inside', inside)
  }, [width, height, thickness, inside])

  return (
    <div ref={box} className="closed-book" role="img" aria-label={text.closedBook}>
      <div className="closed-book-body">
        <div className="closed-book-spine">
          <ScenePicture
            make={spine}
            sessionId={sessionId}
            shape={thickness / height}
            size="large"
          />
        </div>
        <div className="closed-book-front">
          <ScenePicture make={front} sessionId={sessionId} shape={width / height} size="large" />
        </div>
      </div>
      {book.endpapers && (
        <figure>
          <div className="closed-book-inside" />
          <figcaption>{text.endpapers}</figcaption>
        </figure>
      )}
    </div>
  )
}
