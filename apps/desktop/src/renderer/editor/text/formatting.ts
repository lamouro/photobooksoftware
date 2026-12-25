import {
  type Book,
  type Id,
  newId,
  type PageObject,
  type ParagraphLook,
  type Story,
  type TextLook,
  type TextStyle,
} from '@photobook/core'
import {
  changeLook,
  changeParagraphs,
  clearLook,
  isEmptyRange,
  placeIn,
  setStyle,
  sharedLook,
  type TextRange,
  wholeRange,
} from '@photobook/text'
import type { Commit, Typing } from './useTyping.ts'
import { words } from './words.ts'

type Part = { story: Story; range: TextRange }

export const boldWeight = 700
export const isBold = (weight = 0) => weight >= 600

export function formattingOf(book: Book, objects: PageObject[], typing: Typing, commit: Commit) {
  const isTyping = typing.isOn && typing.story !== null && typing.range !== null
  const parts: Part[] = isTyping
    ? [{ story: typing.story!, range: typing.range! }]
    : objects.flatMap((object) => {
        const story = object.kind === 'text' && !object.locked && book.stories[object.storyId]
        return story ? [{ story, range: wholeRange(story) }] : []
      })
  const lines: Part[] = parts.map(({ story, range }) => {
    if (!isEmptyRange(range)) return { story, range }
    const { paragraph } = range.from
    const from = { paragraph, offset: 0 }
    return { story, range: { from, to: placeIn(story, { paragraph, offset: Infinity }) } }
  })
  const found = sharedLook(book.styles, parts)
  const shared = { ...found, text: { ...found.text, ...(isTyping && typing.look) } }
  const wide = sharedLook(book.styles, lines)
  const isCaret = isTyping && isEmptyRange(typing.range!)

  function change(name: string, slide: string | undefined, work: (part: Part) => Story) {
    const key = `${slide} ${lines.map(({ story }) => story.id).join()}`
    commit(
      [{ type: 'putStories', stories: lines.map(work) }],
      name,
      slide ? { merge: { key, pause: 1000 } } : {},
    )
  }
  function setText(values: Partial<TextLook>, slide?: string) {
    if (isCaret) typing.keepLook(values)
    else {
      change(words.steps.look, slide, ({ story, range }) =>
        changeLook(story, book.styles, range, values),
      )
    }
  }
  const asStyle = (id: Id, name: string): TextStyle => {
    const base = book.styles[wide.styleId ?? 'body'] ?? Object.values(book.styles)[0]!
    return {
      id,
      name,
      text: { ...base.text, ...wide.text },
      paragraph: { ...base.paragraph, ...wide.paragraph },
    }
  }
  function putStyle(style: TextStyle, name: string, isNew: boolean) {
    const styles = { ...book.styles, [style.id]: style }
    const stories = lines.map(({ story, range }) => {
      const styled = isNew ? setStyle(story, range, style.id) : story
      return changeParagraphs(changeLook(styled, styles, range, {}), styles, range, {})
    })
    commit(
      [
        { type: 'putStyles', styles: [style] },
        { type: 'putStories', stories },
      ],
      name,
    )
  }

  return {
    count: parts.length,
    shared,
    isChanged: wide.isChanged,
    styleId: wide.styleId,
    setText,
    setParagraph: (values: Partial<ParagraphLook>, slide?: string) =>
      change(words.steps.paragraph, slide, ({ story, range }) =>
        changeParagraphs(story, book.styles, range, values),
      ),
    chooseStyle: (id: Id) =>
      change(words.steps.style, undefined, ({ story, range }) => setStyle(story, range, id)),
    clear: () =>
      change(words.steps.clear, undefined, ({ story, range }) => clearLook(story, range)),
    pushIntoStyle: () => {
      const style = wide.styleId && book.styles[wide.styleId]
      if (style) putStyle(asStyle(style.id, style.name), words.steps.style, false)
    },
    addStyle: (name: string) => putStyle(asStyle(newId(), name), words.steps.newStyle, true),
    toggle: (what: 'bold' | 'italic' | 'underline') => {
      if (what === 'bold') setText({ weight: isBold(shared.text.weight) ? 400 : boldWeight })
      else setText({ [what]: !shared.text[what] })
    },
  }
}

export type Formatting = ReturnType<typeof formattingOf>
