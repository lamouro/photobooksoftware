import { allPages, type Book, type Command, type Id, type Story } from '@photobook/core'
import { lookBefore, paragraphText, replaceText, type TextRange } from './edit.ts'

export type FindOptions = { matchCase: boolean; wholeWords: boolean }
export type TextMatch = {
  pageId: Id
  objectId: Id
  storyId: Id
  locked: boolean
  range: TextRange
  before: string
  found: string
  after: string
}

const around = 24
const letter = '[\\p{L}\\p{M}\\p{N}_]'
const alike: Record<string, string> = { "'": "['‘’]", '"': '["“”]' }

function patternFor(wanted: string, { matchCase, wholeWords }: FindOptions): RegExp {
  const plain = wanted
    .replaceAll(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
    .replaceAll(/['"]/g, (quote) => alike[quote] ?? quote)
  const whole = wholeWords ? `(?<!${letter})${plain}(?!${letter})` : plain
  return new RegExp(whole, matchCase ? 'gu' : 'giu')
}

export function findText(book: Book, wanted: string, options: FindOptions): TextMatch[] {
  if (!wanted) return []
  const pattern = patternFor(wanted, options)
  return allPages(book).flatMap((page) =>
    page.objects.flatMap((object) => {
      const story = object.kind === 'text' ? book.stories[object.storyId] : undefined
      return (story?.paragraphs ?? []).flatMap((content, paragraph) => {
        const text = paragraphText(content)
        return Array.from(text.matchAll(pattern), ({ 0: found, index }): TextMatch => {
          const end = index + found.length
          return {
            pageId: page.id,
            objectId: object.id,
            storyId: story?.id ?? '',
            locked: object.locked,
            range: { from: { paragraph, offset: index }, to: { paragraph, offset: end } },
            before: text.slice(Math.max(0, index - around), index),
            found,
            after: text.slice(end, end + around),
          }
        })
      })
    }),
  )
}

export function replaceMatches(book: Book, matches: TextMatch[], text: string): Command[] {
  const stories = new Map<Id, Story>()
  for (const { storyId, range, locked } of matches.toReversed()) {
    const story = stories.get(storyId) ?? book.stories[storyId]
    if (!story || locked) continue
    const look = lookBefore(story, { ...range.from, offset: range.from.offset + 1 })
    const added = text ? [[{ text, look }]] : [[]]
    stories.set(storyId, replaceText(story, range, added).story)
  }
  return stories.size ? [{ type: 'putStories', stories: [...stories.values()] }] : []
}
