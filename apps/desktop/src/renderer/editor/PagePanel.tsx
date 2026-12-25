import {
  type Book,
  changeGuides,
  clearGuides,
  type Command,
  type Grid,
  type Spread,
  startingGuides,
  writeMeasure,
} from '@photobook/core'
import type { ReactNode } from 'react'
import { MeasureField } from './MeasureField.tsx'
import { Section } from './Section.tsx'
import type { EditorSettings } from './settings.ts'
import { text } from './text.ts'
import { Button } from '../ui/Button.tsx'
import { Field } from '../ui/Field.tsx'
import { Switch } from '../ui/Switch.tsx'

type Props = {
  book: Book
  spread: Spread
  settings: EditorSettings
  precise: boolean
  guidesForAll: boolean
  onGuidesForAll: (forAll: boolean) => void
  onChange: (commands: Command[], slide?: string) => void
  onMeasurements: () => void
  children: ReactNode
}

export function PagePanel({
  book,
  spread,
  settings: { units },
  precise,
  guidesForAll,
  onGuidesForAll,
  onChange,
  onMeasurements,
  children,
}: Props) {
  const { locked, grid } = book.guides ?? startingGuides
  const { width, height } = book.spec.trim
  const setGrid = (values: Partial<Grid>) =>
    onChange([changeGuides(book, { grid: { ...grid, ...values } })], 'grid')
  const count = (key: 'columns' | 'rows') => (
    <Field
      type="number"
      min={1}
      max={48}
      label={text[key]}
      value={grid[key]}
      onChange={({ target: { valueAsNumber } }) => {
        if (valueAsNumber >= 1 && valueAsNumber <= 48) setGrid({ [key]: Math.round(valueAsNumber) })
      }}
    />
  )
  return (
    <>
      <Section title={text.page}>
        <p className="hint">{text.pageHint}</p>
        <p>
          {text.trimSize}: {writeMeasure(width, units)} × {writeMeasure(height, units)}
        </p>
        <Button onClick={onMeasurements}>{text.measurements}</Button>
      </Section>
      {children}
      {precise && (
        <>
          <Section title={text.guideSettings}>
            <p className="hint">{text.guideHelp}</p>
            <Switch label={text.guidesForAll} checked={guidesForAll} onChange={onGuidesForAll} />
            <Switch
              label={text.lockGuides}
              checked={locked}
              onChange={(isLocked) => onChange([changeGuides(book, { locked: isLocked })])}
            />
            <Button disabled={locked} onClick={() => onChange(clearGuides(book, spread))}>
              {text.clearGuides}
            </Button>
          </Section>
          <Section title={text.grid}>
            <Switch
              label={text.grid}
              checked={grid.shown}
              onChange={(shown) => setGrid({ shown })}
            />
            {grid.shown && (
              <div className="pairs">
                {count('columns')}
                {count('rows')}
                <MeasureField
                  label={text.gridGap}
                  unit={units}
                  least={0}
                  value={grid.gap}
                  onChange={(gap) => setGrid({ gap })}
                />
                <MeasureField
                  label={text.gridMargin}
                  unit={units}
                  least={0}
                  value={grid.margin}
                  onChange={(margin) => setGrid({ margin })}
                />
              </div>
            )}
          </Section>
        </>
      )}
    </>
  )
}
