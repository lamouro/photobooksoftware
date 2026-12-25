import { useEffect, useRef } from 'react'
import type { Book, Id, Page } from '@photobook/core'
import './PagePicture.css'

type Props = { book: Book; page: Page; sessionId: Id; label: string }

const height = 320

export function PagePicture({ book, page, sessionId, label }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const { trim } = book.spec
  useEffect(() => {
    let isGone = false
    void import('./drawing.ts')
      .then(({ pagePicture }) => pagePicture(book, page, sessionId, height))
      .then((picture) => {
        if (!isGone) canvas.current?.getContext('2d')?.drawImage(picture, 0, 0)
      })
    return () => {
      isGone = true
    }
  }, [book, page, sessionId])
  return (
    <canvas
      ref={canvas}
      className="page-picture"
      width={Math.round((trim.width / trim.height) * height)}
      height={height}
      role="img"
      aria-label={label}
    />
  )
}
