import { type Book, spreadPages, spreadsOf } from '@photobook/core'
import { text } from './text.ts'

type Props = { book: Book; spreadIndex: number; onOpen: (index: number) => void }

export function PageStrip({ book, spreadIndex, onOpen }: Props) {
  return (
    <nav className="page-strip" aria-label={text.strip}>
      {spreadsOf(book).map((spread, index) => {
        const orders = spreadPages(spread).map(({ order }) => order + 1)
        return (
          <button
            key={orders[0]}
            type="button"
            aria-label={text.pages(orders)}
            aria-current={index === spreadIndex ? 'page' : undefined}
            onClick={() => onOpen(index)}
          >
            {text.shortPages(orders)}
          </button>
        )
      })}
    </nav>
  )
}
