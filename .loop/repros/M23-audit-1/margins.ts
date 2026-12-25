import { type Book, insideMargin, linkedBoxes, sideOf } from '@photobook/core'
import { storyOf } from '../../../packages/layouts/tests/long-text.ts'

export function pagesInFold(book: Book): number[] {
  const margin = insideMargin(book)
  return linkedBoxes(book, storyOf(book).id).flatMap(({ page, box }) => {
    const atFold =
      sideOf(book, page) === 'right' ? box.x : book.spec.trim.width - box.x - box.width
    return atFold < margin - 0.01 ? [page.order + 1] : []
  })
}
