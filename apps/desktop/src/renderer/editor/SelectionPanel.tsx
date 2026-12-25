import {
  type Book,
  type Command,
  type FieldName,
  fillWith,
  type ObjectChanges,
  type Page,
  type PageObject,
  type Spread,
} from '@photobook/core'
import { captionFields, pageFields } from '@photobook/render'
import { type Actions, ArrangePanel } from './ArrangePanel.tsx'
import type { Cropping } from './Canvas.tsx'
import { FramePanel } from './FramePanel.tsx'
import type { PhotoAddress } from './pictures.ts'
import type { EditorSettings } from './settings.ts'
import { text } from './text.ts'
import type { Formatting } from './text/formatting.ts'
import { LinkPanel } from './text/LinkPanel.tsx'
import { LinePanel, ShapePanel } from './text/ShapePanel.tsx'
import { TextPanel } from './text/TextPanel.tsx'
import type { Typing } from './text/useTyping.ts'
import { words } from './text/words.ts'

type Props = {
  book: Book
  spread: Spread
  page: Page | null
  chosen: PageObject[]
  crop: Cropping | null
  typing: Typing
  formatting: Formatting
  settings: EditorSettings
  precise: boolean
  readOnly: boolean
  isStyleReady: boolean
  actions: Actions
  address: PhotoAddress
  onChange: (changes: ObjectChanges, name: string, slide?: string) => void
  onCommit: (commands: Command[], name: string) => boolean
  onCrop: (cropping: Cropping | null) => void
  onAcceptCrop: () => void
  onMove: () => void
  onField: (field: FieldName) => void
}

export function SelectionPanel(props: Props) {
  const { book, spread, page, chosen, crop, typing, settings, precise, onChange, onCommit } = props
  const free = chosen.filter(({ locked }) => !locked)
  const frames = free.filter((object) => object.kind === 'photo')
  const texts = free.filter((object) => object.kind === 'text')
  const shapes = free.filter((object) => object.kind === 'shape')
  const lines = free.filter((object) => object.kind === 'line')
  const isAll = (some: unknown[]) => some.length === chosen.length
  const change = (values: ObjectChanges[string], name: string, slide?: string) =>
    onChange(Object.fromEntries(free.map(({ id }) => [id, values])), name, slide)
  return (
    <>
      {isAll(frames) && (
        <FramePanel
          book={book}
          spread={spread}
          frames={frames}
          cropping={crop}
          address={props.address}
          onChange={(values, name, slide) =>
            onChange(
              Object.fromEntries(frames.map((frame) => [frame.id, values(frame)])),
              text.steps[name],
              slide,
            )
          }
          onCrop={props.onCrop}
          onAcceptCrop={props.onAcceptCrop}
          onMove={props.onMove}
          onFill={(area) => {
            const [frame] = frames
            if (frame) onCommit(fillWith(book, spread, frame.id, area), text.steps.fill)
          }}
        />
      )}
      {isAll(texts) && (
        <TextPanel
          book={book}
          boxes={texts}
          typing={typing}
          formatting={props.formatting}
          fields={{
            ...(page && pageFields(book, page)),
            ...(page && typing.box && captionFields(book, page, typing.box)),
          }}
          units={settings.units}
          precise={precise}
          onBox={(values, slide) => change(values, words.steps.box, slide)}
          onField={props.onField}
          onEdit={() => typing.box && typing.begin(typing.box.id)}
        />
      )}
      {isAll(texts) && !props.readOnly && (
        <LinkPanel book={book} boxes={texts} typing={typing} onCommit={onCommit} />
      )}
      {isAll(shapes) && (
        <ShapePanel
          shapes={shapes}
          precise={precise}
          onChange={(values, slide) => change(values, words.steps.shape, slide)}
        />
      )}
      {isAll(lines) && (
        <LinePanel
          lines={lines}
          onChange={(values, slide) => change(values, words.steps.line, slide)}
        />
      )}
      {!crop && (
        <ArrangePanel
          book={book}
          page={page}
          objects={chosen}
          settings={settings}
          precise={precise}
          isStyleReady={props.isStyleReady}
          actions={props.actions}
        />
      )}
    </>
  )
}
