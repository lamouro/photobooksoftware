import type { Book, Page, PhotoFrame, TextBox } from '@photobook/core'
import type { FieldValues } from '@photobook/text'

const dates = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' })

function dateText(takenAt: string | null | undefined): string {
  const date = new Date(`${takenAt?.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? '' : dates.format(date)
}

export function pageFields(book: Book, page: Page): FieldValues {
  const index = book.pages.findIndex(({ id }) => id === page.id)
  const chapter = book.chapters
    .map(({ name, startPageId }) => ({
      name,
      start: book.pages.findIndex(({ id }) => id === startPageId),
    }))
    .filter(({ start }) => start >= 0 && start <= index)
    .toSorted((a, b) => a.start - b.start)
    .at(-1)
  return {
    bookTitle: book.title,
    bookSubtitle: book.subtitle,
    author: book.author,
    chapterName: chapter?.name ?? '',
    pageNumber: index < 0 ? '' : `${index + book.pageNumbers.start}`,
  }
}

export function captionFields(book: Book, page: Page, box: TextBox): FieldValues {
  const frame = page.objects.find(
    (object): object is PhotoFrame => object.kind === 'photo' && object.captionId === box.id,
  )
  const photo = frame?.photoId ? book.photos[frame.photoId] : undefined
  return {
    photoDate: dateText(photo?.takenAt),
    photoCaption: photo?.caption ?? '',
    photoFileName: photo?.name ?? '',
  }
}
