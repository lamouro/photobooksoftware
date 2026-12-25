import { fillYear, type Notebook, pagesForYear, writeMeasure } from '@photobook/core'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Select } from '../../ui/Select.tsx'
import { Slider } from '../../ui/Slider.tsx'
import { ColorField } from '../ColorField.tsx'
import { type Desk, sliding } from '../design/desk.ts'
import { Section } from '../Section.tsx'
import { withCover } from '@photobook/layouts'
import { text } from './text.ts'

type Props = { desk: Desk; notebook: Notebook }
const designs = Object.entries(text.designs) as [Notebook['design'], string][]

export function NotebookPages({ desk, notebook }: Props) {
  const { book, units, commit, latest } = desk
  const { design, spacing, margin, color, startsOn } = notebook
  const change = (values: Partial<Notebook>, slide?: string) =>
    commit(
      [
        {
          type: 'changeBook',
          values: { notebook: { ...(latest().notebook ?? notebook), ...values } },
        },
      ],
      text.steps.notebook,
      slide ? sliding(slide) : {},
    )
  const isDated = design === 'week' || design === 'diary'
  const year = pagesForYear(notebook)

  return (
    <Section title={text.notebook}>
      <Select
        label={text.design}
        value={design}
        options={designs}
        onChange={(next) => change({ design: next })}
      />
      {isDated && (
        <Field
          type="date"
          label={text.startsOn}
          help={text.startsHelp}
          min="1900-01-01"
          max="2999-12-31"
          value={startsOn ?? ''}
          onChange={({ target }) => {
            if (target.validity.valid) change({ startsOn: target.value || null })
          }}
        />
      )}
      {year > 0 && (
        <>
          <p className="hint">{text.yearPages(year, book.pages.length)}</p>
          {book.pages.length < year && (
            <Button
              onClick={() => commit(withCover(book, fillYear(book, notebook)), text.steps.notebook)}
            >
              {text.addYear}
            </Button>
          )}
        </>
      )}
      {design !== 'blank' && (
        <>
          <Slider
            label={text.spacing}
            min={9}
            max={43}
            step={0.25}
            value={spacing}
            show={(value) => writeMeasure(value, units)}
            onChange={(value) => change({ spacing: value }, 'notebook spacing')}
          />
          <Slider
            label={text.margin}
            min={18}
            max={108}
            step={1}
            value={margin}
            show={(value) => writeMeasure(value, units)}
            onChange={(value) => change({ margin: value }, 'notebook margin')}
          />
          <ColorField
            label={text.lineColor}
            color={color}
            onChange={(next) => change({ color: next }, 'notebook color')}
          />
        </>
      )}
    </Section>
  )
}
