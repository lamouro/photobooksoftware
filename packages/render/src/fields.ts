import type { Book, Page, PhotoFrame, Run, Story, TextBox } from '@photobook/core'
import type { FieldValues } from '@photobook/text'

const dates = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' })

const isContents = (run: Run) => 'field' in run && run.field === 'contents'

function dateText(takenAt: string | null | undefined): string {
  const date = new Date(`${takenAt?.slice(0, 10)}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? '' : dates.format(date)
}

const chapterStarts = (book: Book) =>
  book.chapters
    .map(({ name, startPageId }) => ({
      name,
      start: book.pages.findIndex(({ id }) => id === startPageId),
    }))
    .filter(({ start }) => start >= 0)
    .toSorted((a, b) => a.start - b.start)

export function withContents(book: Book, story: Story): Story {
  if (!story.paragraphs.some(({ runs }) => runs.some(isContents))) return story
  const chapters = chapterStarts(book)
  return {
    ...story,
    paragraphs: story.paragraphs.flatMap((paragraph) => {
      const look = paragraph.runs.find(isContents)?.look
      if (!paragraph.runs.some(isContents) || !chapters.length) return [paragraph]
      return chapters.map(({ name, start }) => ({
        ...paragraph,
        runs: [{ text: `${start + book.pageNumbers.start}\u2003${name}`, ...(look && { look }) }],
      }))
    }),
  }
}

export function pageFields(book: Book, page: Page): FieldValues {
  const index = book.pages.findIndex(({ id }) => id === page.id)
  const chapter = chapterStarts(book)
    .filter(({ start }) => start <= index)
    .at(-1)
  return {
    bookTitle: book.title,
    bookSubtitle: book.subtitle,
    author: book.author,
    chapterName: chapter?.name ?? '',
    issueNumber: book.issue?.number ?? '',
    issueDate: book.issue?.date ?? '',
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
