import {
  allPages,
  apply,
  type Book,
  type Command,
  type Id,
  invert,
  isLinked,
  linkedBoxes,
  pageLeft,
  placeBox,
  type Point,
  type Run,
  type Spread,
  spreadPages,
  type Story,
  type TextBox,
  type TextLook,
} from '@photobook/core'
import { boxHolding, layoutBox } from '@photobook/render'
import {
  caretAt,
  columnWidth,
  isEmptyRange,
  lineEdge,
  lineStep,
  lookBefore,
  ownLook,
  placeIn,
  positionAt,
  rangeOf,
  replaceText,
  stepFrom,
  type TextLayout,
  type TextPosition,
  type TextRange,
  type Tidying,
  tidyTyped,
  wholeRange,
  wordAt,
} from '@photobook/text'
import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import { fonts } from '../../fonts.ts'
import { keepTextSelection } from './selection.ts'
import { words } from './words.ts'

type Ends = { anchor: TextPosition; focus: TextPosition }
type State = Ends & {
  id: Id
  story: Story | null
  x: number | null
  look: Partial<TextLook> | null
  composing: string
  isFresh: boolean
  takesFocus: boolean
}
type Placed = { pageId: Id; box: TextBox; layout: TextLayout }
export type Commit = (
  commands: Command[],
  name: string,
  options?: { merge?: { key: string; pause: number } },
) => boolean
type Props = {
  book: Book
  drawable: Book | null
  spread: Spread
  selection: Id[]
  readOnly: boolean
  tidying: Tidying
  commit: Commit
  onFollow: (pageId: Id, boxId: Id) => void
}
type Unit = 'character' | 'word'
export type Move =
  { kind: Unit | 'line'; by: -1 | 1 } | { kind: 'edge'; by: -1 | 1; ofAll: boolean }

const start: TextPosition = { paragraph: 0, offset: 0 }
const burst = 1000
const remembered = new WeakMap<Story, Ends>()

const isAutomatic = ({ paragraphs }: Story) =>
  paragraphs.some(({ runs }) => runs.some((run) => 'field' in run && run.field === 'contents'))

function place(book: Book, spread: Spread, id: Id | undefined): Placed | null {
  const wanted = new Set(spreadPages(spread).map((page) => page.id))
  for (const page of allPages(book).filter((each) => wanted.has(each.id))) {
    const box = page.objects.find((object) => object.id === id)
    if (box?.kind === 'text') {
      return { pageId: page.id, box, layout: layoutBox(book, page, box, fonts) }
    }
  }
  return null
}

const isPastText = (book: Book, box: TextBox, { lines }: TextLayout) =>
  !lines.length && isLinked(book, box.storyId)

function lineBeside(
  book: Book,
  { box, layout }: Placed,
  focus: TextPosition,
  by: -1 | 1,
  wanted: number | null,
): { position: TextPosition; x: number } | null {
  const caret = caretAt(layout, focus)
  const line = caret && layout.lines[caret.line]
  if (!line || layout.lines[caret.line + by]) return null
  const links = linkedBoxes(book, box.storyId)
  const beside = links[links.findIndex((link) => link.box.id === box.id) + by]
  if (!beside) return null
  const target = layoutBox(book, beside.page, beside.box, fonts)
  if (!target.lines.length) return null
  const x = wanted ?? caret.x - line.column * (columnWidth(box) + box.columnGap)
  const column = by > 0 ? 0 : target.lines.at(-1)!.column
  const across = x + column * (columnWidth(beside.box) + beside.box.columnGap)
  const y = by > 0 ? 0 : beside.box.height
  return { position: positionAt(target, beside.box, { x: across, y }), x }
}

export function useTyping(props: Props) {
  const { book, drawable, spread, selection, readOnly, tidying, commit, onFollow } = props
  const [state, setState] = useState<State | null>(null)
  const only = selection.length === 1 ? selection[0] : undefined
  const own = spreadPages(spread)
    .flatMap(({ objects }) => objects)
    .find(({ id }) => id === only)
  const box = own?.kind === 'text' ? own : null
  const story = (box && book.stories[box.storyId]) ?? null
  const isOn = state !== null && state.id === only && !box?.locked && !box?.hidden && !readOnly
  const known = isOn && story ? state : null

  const ends: Ends | null = useMemo(() => {
    if (!known || !story) return null
    const { anchor, focus } =
      known.story === null || known.story === story ? known : (remembered.get(story) ?? known)
    return { anchor: placeIn(story, anchor), focus: placeIn(story, focus) }
  }, [known, story])
  const range = useMemo(() => ends && rangeOf(ends.anchor, ends.focus), [ends])
  const composing = known?.composing ?? ''
  const ownLookNow = known?.look ?? null

  const composed = useMemo(() => {
    if (!story || !range || !composing) return null
    return replaceText(story, range, [
      [{ text: composing, look: typingLook(story, range, ownLookNow) }],
    ])
  }, [story, range, composing, ownLookNow])
  const draft: Command[] = useMemo(
    () => (composed ? [{ type: 'putStories', stories: [composed.story] }] : []),
    [composed],
  )
  const drawn = useMemo(() => {
    if (!drawable) return null
    const stories = composed
      ? { ...drawable.stories, [composed.story.id]: composed.story }
      : drawable.stories
    return place({ ...drawable, stories }, spread, only)
  }, [drawable, composed, spread, only])

  const storyId = story?.id
  useEffect(() => {
    keepTextSelection(storyId && range ? { storyId, ...range } : null)
    return () => keepTextSelection(null)
  }, [storyId, range])

  const put = (values: Partial<State>) => setState((now) => now && { ...now, ...values })

  const focused = ends?.focus
  const home = useMemo(() => {
    if (!story || !focused || composing || drawable !== book) return null
    return isLinked(book, story.id) ? boxHolding(book, story.id, focused, fonts) : null
  }, [book, drawable, story, focused, composing])
  const follow = useEffectEvent(() => {
    if (!home || home.box.id === only || home.box.locked) return
    put({ id: home.box.id })
    onFollow(home.page.id, home.box.id)
  })
  useEffect(() => {
    if (!home) return undefined
    const wait = requestAnimationFrame(() => follow())
    return () => cancelAnimationFrame(wait)
  }, [home])

  function begin(
    id: Id,
    options: { at?: Point; range?: TextRange; isFresh?: boolean; takesFocus?: boolean } = {},
  ) {
    const wanted = allPages(book)
      .flatMap(({ objects }) => objects)
      .find((object) => object.id === id)
    const wantedStory = wanted?.kind === 'text' ? book.stories[wanted.storyId] : undefined
    if (readOnly || (wantedStory && isAutomatic(wantedStory))) return
    const { at, isFresh = false, takesFocus = true } = options
    const found = drawable && place(drawable, spread, id)
    const target = found && drawable.stories[found.box.storyId]
    const page = found && allPages(book).find((each) => each.id === found.pageId)
    const from =
      at && found && page && !isPastText(book, found.box, found.layout)
        ? positionAt(found.layout, found.box, inside(book, page, found.box, at))
        : target
          ? wholeRange(target).to
          : start
    setState({
      id,
      story: null,
      anchor: options.range?.from ?? from,
      focus: options.range?.to ?? from,
      x: null,
      look: null,
      composing: '',
      isFresh,
      takesFocus,
    })
  }

  const pointIn = (at: Point): Point | null => {
    const page = drawn && allPages(book).find(({ id }) => id === drawn.pageId)
    return drawn && page ? inside(book, page, drawn.box, at) : null
  }
  const positionOf = (at: Point) => {
    const point = pointIn(at)
    return point && drawn ? positionAt(drawn.layout, drawn.box, point) : null
  }

  function moveTo(focus: TextPosition, extend: boolean, x: number | null = null) {
    if (!ends || !story) return
    const next = { anchor: extend ? ends.anchor : focus, focus }
    remembered.set(story, next)
    put({ ...next, story, x, look: null, isFresh: false, takesFocus: true })
  }
  function choose({ from, to }: TextRange) {
    if (!story) return
    remembered.set(story, { anchor: from, focus: to })
    put({ anchor: from, focus: to, story, x: null, look: null, takesFocus: true })
  }

  function write(
    from: Story,
    at: TextRange,
    added: Run[][],
    name: string,
    merge?: { key: string; pause: number },
  ): { story: Story; end: TextPosition } | null {
    if (ends && !remembered.has(from)) remembered.set(from, ends)
    const next = replaceText(from, at, added)
    const isDone = commit(
      [{ type: 'putStories', stories: [next.story] }],
      name,
      merge ? { merge } : {},
    )
    if (!isDone) return null
    const position = { anchor: next.end, focus: next.end }
    remembered.set(next.story, position)
    put({
      ...position,
      story: next.story,
      x: null,
      look: null,
      composing: '',
      isFresh: false,
      takesFocus: true,
    })
    return next
  }

  function type(text: string) {
    if (!story || !range || !text) return
    const look = typingLook(story, range, ownLookNow)
    const merge = { key: `typing ${story.id}`, pause: burst }
    const typed = write(story, range, [[{ text, look }]], words.steps.type, merge)
    const runs = typed?.story.paragraphs[typed.end.paragraph]?.runs ?? []
    const { offset } = range.from
    const before = runs
      .map((run) => ('text' in run ? run.text : 'x'))
      .join('')
      .slice(0, offset)
    const tidy = typed && tidyTyped(before, text, tidying)
    if (!tidy) return
    const from = { ...range.from, offset: offset - tidy.back }
    write(typed.story, { from, to: typed.end }, [[{ text: tidy.text, look }]], words.steps.tidy)
  }

  function insert(added: Run[][], name: string, isPasted = false) {
    if (!story || !range) return
    const { weight, italic, ...rest } = typingLook(story, range, ownLookNow)
    const look = {
      ...rest,
      ...(!isPasted && weight !== undefined && { weight }),
      ...(!isPasted && italic !== undefined && { italic }),
    }
    const styled = added.map((runs) =>
      runs.map((run): Run => ({ ...run, look: { ...look, ...run.look } })),
    )
    write(story, range, styled, name)
  }

  function breakLine(isParagraph: boolean) {
    if (!isParagraph) type('\n')
    else if (story && range) {
      const merge = { key: `typing ${story.id}`, pause: burst }
      write(story, range, [[], []], words.steps.type, merge)
    }
  }

  function remove(by: -1 | 1, unit: Unit) {
    if (!story || !ends || !range) return
    const at = isEmptyRange(range)
      ? rangeOf(ends.focus, stepFrom(story, ends.focus, by, unit))
      : range
    if (isEmptyRange(at)) return
    write(story, at, [[]], words.steps.delete, { key: `delete ${story.id}`, pause: burst })
  }

  function move(step: Move, extend: boolean) {
    if (!story || !ends || !range) return
    if (step.kind === 'line') {
      const found =
        drawn &&
        (lineBeside(book, drawn, ends.focus, step.by, known?.x ?? null) ??
          lineStep(drawn.layout, drawn.box, ends.focus, step.by, known?.x ?? undefined))
      if (found) moveTo(found.position, extend, found.x)
    } else if (step.kind === 'edge') {
      const whole = wholeRange(story)
      const all = step.by < 0 ? whole.from : whole.to
      const line = drawn ? lineEdge(drawn.layout, ends.focus, step.by) : all
      moveTo(step.ofAll ? all : line, extend)
    } else if (!extend && !isEmptyRange(range)) moveTo(step.by < 0 ? range.from : range.to, false)
    else moveTo(stepFrom(story, ends.focus, step.by, step.kind), extend)
  }

  return {
    box,
    story,
    layout: drawn?.layout ?? null,
    range,
    caret: composed?.end ?? ends?.focus ?? null,
    composed: composed && range ? { from: range.from, to: composed.end } : null,
    isOn: known !== null,
    isAutomatic: story !== null && isAutomatic(story),
    isFresh: known?.isFresh ?? false,
    takesFocus: known?.takesFocus ?? false,
    look: ownLookNow,
    draft,
    begin,
    end: () => setState(null),
    compose: (text: string) => put({ composing: text }),
    keepLook(values: Partial<TextLook>) {
      const style = range && story && book.styles[story.paragraphs[range.from.paragraph]!.styleId]
      if (style)
        put({ look: ownLook({ ...typingLook(story, range, ownLookNow), ...values }, style) })
    },
    type,
    insert,
    breakLine,
    remove,
    move,
    choose,
    holds(at: Point): boolean {
      const point = pointIn(at)
      return (
        point !== null &&
        drawn !== null &&
        point.x >= 0 &&
        point.y >= 0 &&
        point.x <= drawn.box.width &&
        point.y <= drawn.box.height
      )
    },
    press(at: Point, extend: boolean) {
      const found = positionOf(at)
      if (found) moveTo(found, extend)
    },
    chooseAt(at: Point, what: 'word' | 'paragraph') {
      const found = positionOf(at)
      if (!found || !story) return
      const { paragraph } = found
      const line = { paragraph, offset: 0 }
      const end = placeIn(story, { paragraph, offset: Infinity })
      choose(what === 'word' ? wordAt(story, found) : { from: line, to: end })
    },
    chooseAll: () => story && choose(wholeRange(story)),
  }
}

export type Typing = ReturnType<typeof useTyping>

function typingLook(
  story: Story,
  range: TextRange,
  chosen: Partial<TextLook> | null,
): Partial<TextLook> {
  const { from } = range
  return (
    chosen ?? lookBefore(story, isEmptyRange(range) ? from : { ...from, offset: from.offset + 1 })
  )
}

function inside(book: Book, page: Parameters<typeof pageLeft>[1], box: TextBox, at: Point): Point {
  return apply(invert(placeBox(box)), { x: at.x - pageLeft(book, page), y: at.y })
}
