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

type Folded = { text: string; originalAt: (index: number) => number }

function folded(text: string): Folded {
  if (text.normalize() === text) return { text, originalAt: (index) => index }
  const places: number[] = []
  let whole = ''
  for (const { segment, index } of new Intl.Segmenter().segment(text)) {
    const joined = segment.normalize()
    const shorter = segment.length - joined.length
    for (let at = 0; at < joined.length; at += 1) places.push(index + (at && at + shorter))
    whole += joined
  }
  return { text: whole, originalAt: (index) => places[index] ?? text.length }
}

export function findText(book: Book, wanted: string, options: FindOptions): TextMatch[] {
  if (!wanted) return []
  const pattern = patternFor(wanted.normalize(), options)
  return allPages(book).flatMap((page) =>
    page.objects.flatMap((object) => {
      const story = object.kind === 'text' ? book.stories[object.storyId] : undefined
      return (story?.paragraphs ?? []).flatMap((content, paragraph) => {
        const text = paragraphText(content)
        const { text: searched, originalAt } = folded(text)
        return Array.from(searched.matchAll(pattern), ({ 0: match, index: at }): TextMatch => {
          const [index, end] = [originalAt(at), originalAt(at + match.length)]
          return {
            pageId: page.id,
            objectId: object.id,
            storyId: story?.id ?? '',
            locked: object.locked,
            range: { from: { paragraph, offset: index }, to: { paragraph, offset: end } },
            before: text.slice(Math.max(0, index - around), index),
            found: text.slice(index, end),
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
