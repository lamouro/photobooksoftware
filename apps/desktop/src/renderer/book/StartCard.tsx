import type { Book } from '@photobook/core'
import { words } from '../google/words.ts'
import { text } from '../text.ts'
import { Button } from '../ui/Button.tsx'
import { useBook } from './BookContext.ts'
import './StartCard.css'

export const hasEmptyPages = ({ pages }: Book) => pages.every(({ objects }) => !objects.length)
export const isUnstarted = (book: Book) => hasEmptyPages(book) && !Object.keys(book.photos).length

export function StartCard() {
  const { importer, google } = useBook()
  const isBusy = importer.progress !== null
  return (
    <div className="start-card">
      <div>
        <Button kind="primary" disabled={isBusy} onClick={() => void importer.choose('files')}>
          {text.addPhotos}
        </Button>
        <Button disabled={isBusy || google.stage !== null} onClick={() => void google.add()}>
          {words.add}
        </Button>
      </div>
      <p>{text.dropAnywhere}</p>
    </div>
  )
}
