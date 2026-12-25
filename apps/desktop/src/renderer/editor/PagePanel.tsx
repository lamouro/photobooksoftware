import {
  changeGuides,
  clearGuides,
  type Command,
  type Grid,
  startingGuides,
  writeMeasure,
} from '@photobook/core'
import { X } from 'lucide-react'
import { CoverPanel } from './design/CoverPanel.tsx'
import { type Desk, sliding } from './design/desk.ts'
import { MeasureField } from './MeasureField.tsx'
import { Section } from './Section.tsx'
import { PageSettings } from './pages/PageSettings.tsx'
import { text } from './text.ts'
import { BookPanel } from './text/BookPanel.tsx'
import { words } from './text/words.ts'
import { Button } from '../ui/Button.tsx'
import { IconButton } from '../ui/IconButton.tsx'
import { Field } from '../ui/Field.tsx'
import { Switch } from '../ui/Switch.tsx'

type Props = {
  desk: Desk
  precise: boolean
  guidesForAll: boolean
  onGuidesForAll: (forAll: boolean) => void
  onMeasurements: () => void
  onClose: () => void
}

export function PagePanel(props: Props) {
  const { desk, precise, guidesForAll, onGuidesForAll, onMeasurements, onClose } = props
  const { book, spread, units, commit } = desk
  const { locked, grid } = book.guides ?? startingGuides
  const { width, height } = book.spec.trim
  const change = (commands: Command[], slide?: string) =>
    commit(commands, text.steps.guide, slide ? sliding(slide) : {})
  const setGrid = (values: Partial<Grid>) =>
    change([changeGuides(book, { grid: { ...grid, ...values } })], 'grid')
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
      <header className="panel-head">
        <h2>{text.pageSettings}</h2>
        <IconButton icon={X} label={text.close} onClick={onClose} />
      </header>
      {desk.spreadIndex < 0 ? (
        <CoverPanel desk={desk} onMeasure={onMeasurements} />
      ) : (
        <>
          <Section title={text.page}>
            <p>
              {text.trimSize}: {writeMeasure(width, units)} × {writeMeasure(height, units)}
            </p>
            <Button onClick={onMeasurements}>{text.measurements}</Button>
          </Section>
          <PageSettings desk={desk} />
          <BookPanel
            book={book}
            onChange={(values, slide) =>
              commit([{ type: 'changeBook', values }], words.steps.book, sliding(`book ${slide}`))
            }
          />
        </>
      )}
      {precise && (
        <>
          <Section title={text.guideSettings}>
            <p className="hint">{text.guideHelp}</p>
            <Switch label={text.guidesForAll} checked={guidesForAll} onChange={onGuidesForAll} />
            <Switch
              label={text.lockGuides}
              checked={locked}
              onChange={(isLocked) => change([changeGuides(book, { locked: isLocked })])}
            />
            <Button disabled={locked} onClick={() => change(clearGuides(book, spread))}>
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
