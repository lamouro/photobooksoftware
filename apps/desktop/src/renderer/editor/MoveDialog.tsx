import type { Book, Id } from '@photobook/core'
import { useState } from 'react'
import { text } from './text.ts'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Field } from '../ui/Field.tsx'

type Props = {
  book: Book
  onMove: (pageId: Id) => void
  onClose: () => void
}

export function MoveDialog({ book, onMove, onClose }: Props) {
  const [number, setNumber] = useState('')
  const page = book.pages[Number(number) - 1]
  const move = () => {
    if (!page) return
    onMove(page.id)
    onClose()
  }
  return (
    <Dialog
      title={text.moveTitle}
      message={text.moveHelp(book.pages.length)}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{text.cancel}</Button>
          <Button kind="primary" disabled={!page} onClick={move}>
            {text.move}
          </Button>
        </>
      }
    >
      <Field
        label={text.pageNumber}
        type="number"
        min={1}
        max={book.pages.length}
        value={number}
        onChange={({ target }) => setNumber(target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') move()
        }}
      />
    </Dialog>
  )
}
