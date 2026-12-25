import {
  type Book,
  type Color,
  coverGeometry,
  type CoverType,
  canResize,
  papersFor,
  sizeOf,
  writeMeasure,
} from '@photobook/core'
import { changeSpec, spineText } from '@photobook/layouts'
import { useState } from 'react'
import { fonts, loadFonts } from '../../fonts.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Select } from '../../ui/Select.tsx'
import { Switch } from '../../ui/Switch.tsx'
import { ColorField } from '../ColorField.tsx'
import { Section } from '../Section.tsx'
import { Barcode } from './Barcode.tsx'
import { ClosedBook } from './ClosedBook.tsx'
import { commitCover, type Desk, sliding } from './desk.ts'
import './design.css'
import { ResizeButton } from './ResizeButton.tsx'
import { text } from './text.ts'

type Direction = keyof typeof text.directions
const cream: Color = { space: 'cmyk', c: 6, m: 8, y: 18, k: 0 }

const spineBoxes = ({ cover }: Book) =>
  cover.objects.filter(({ kind, name }) => kind === 'text' && name?.startsWith('Spine '))

const directionOf = (book: Book): Direction => (spineBoxes(book)[0]?.angle === 270 ? 'up' : 'down')

export function CoverPanel({ desk, onMeasure }: { desk: Desk; onMeasure: () => void }) {
  const { book, sessionId, readOnly, units, commit, latest, tell } = desk
  const [wanted, setWanted] = useState<Direction>(() => directionOf(book))
  const hasSpine = spineBoxes(book).length > 0
  const direction = hasSpine ? directionOf(book) : wanted
  const { panels, measurements } = coverGeometry(book)
  const { spec, cover, issue } = book

  async function writeSpine(name: string, to: Direction, slide?: string) {
    await loadFonts({ styles: latest().styles, stories: [] })
    const { commands, leftOff } = spineText(latest(), fonts, { direction: to })
    commit(commands, name, slide ? sliding(slide) : {})
    if (leftOff) tell(text.leftOff[leftOff])
  }
  const setDetail = (key: 'title' | 'subtitle' | 'author', value: string) => {
    commit([{ type: 'changeBook', values: { [key]: value } }], text.steps.details, sliding(key))
    if (hasSpine) void writeSpine(text.steps.details, direction, key)
  }
  const setCover = (next: CoverType) => {
    const papers = papersFor(next, spec.size)
    const paper = papers.includes(spec.paper) ? spec.paper : papers[0]!
    commitCover(desk, changeSpec(book, { cover: next, paper }), text.steps.cover)
  }
  const setEndpapers = (endpapers: Color | null, slide?: string) =>
    commit(
      [{ type: 'changeBook', values: { endpapers } }],
      text.steps.endpapers,
      slide ? sliding(slide) : {},
    )

  return (
    <fieldset className="page-settings" disabled={readOnly}>
      <Section title={text.closedBook}>
        <ClosedBook book={book} sessionId={sessionId} />
        <p className="hint">{text.closedHelp}</p>
      </Section>
      <Section title={text.cover}>
        {(['title', 'subtitle', 'author'] as const).map((key) => (
          <Field
            key={key}
            label={text[key]}
            value={book[key]}
            maxLength={200}
            onChange={({ target }) => setDetail(key, target.value)}
          />
        ))}
        {issue && (
          <div className="pairs">
            {(['number', 'date'] as const).map((key) => (
              <Field
                key={key}
                label={text.issue[key]}
                value={issue[key]}
                maxLength={100}
                onChange={({ target }) =>
                  commit(
                    [
                      {
                        type: 'changeBook',
                        values: { issue: { ...issue, [key]: target.value } },
                      },
                    ],
                    text.steps.details,
                    sliding(`issue ${key}`),
                  )
                }
              />
            ))}
          </div>
        )}
        <Select
          label={text.coverType}
          value={spec.cover}
          options={sizeOf(spec.size).covers.map((key) => [key, text.covers[key]])}
          onChange={setCover}
        />
        {canResize(spec) && <ResizeButton desk={desk} />}
      </Section>
      <Section title={text.spine}>
        <Switch
          label={text.spineText}
          checked={hasSpine}
          onChange={(isOn) => {
            if (isOn) void writeSpine(text.steps.spine, direction)
            else
              commit(
                [
                  {
                    type: 'deleteObjects',
                    pageId: cover.id,
                    objectIds: spineBoxes(book).map(({ id }) => id),
                  },
                ],
                text.steps.spine,
              )
          }}
        />
        <Select
          label={text.direction}
          value={direction}
          options={Object.entries(text.directions) as [Direction, string][]}
          onChange={(next) => {
            setWanted(next)
            if (hasSpine) void writeSpine(text.steps.spine, next)
          }}
        />
        <p>{text.spineWidth(writeMeasure(panels.spine.width, units))}</p>
        <p className="hint">{text.measurements[measurements]}</p>
        <Button onClick={onMeasure}>{text.enter}</Button>
      </Section>
      <Barcode desk={desk} />
      <Section title={text.endpapers}>
        <Switch
          label={text.colorEndpapers}
          checked={Boolean(book.endpapers)}
          onChange={(isOn) => setEndpapers(isOn ? (book.theme?.colors[3] ?? cream) : null)}
        />
        {book.endpapers && (
          <ColorField
            label={text.endpaperColor}
            color={book.endpapers}
            onChange={(color) => setEndpapers(color, 'endpapers')}
          />
        )}
        <p className="hint">{text.endpapersHelp}</p>
      </Section>
    </fieldset>
  )
}
