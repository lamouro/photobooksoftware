import { useId } from 'react'
import type { PageRange } from '../../shared/exports.ts'
import { Field } from '../ui/Field.tsx'
import { Select } from '../ui/Select.tsx'
import './choices.css'
import { exportText as text } from './text.ts'

type ChoicesProps<Value extends string> = {
  legend: string
  value: Value
  options: Partial<Record<Value, [name: string, help: string]>>
  onChange: (value: Value) => void
}

export function Choices<Value extends string>(props: ChoicesProps<Value>) {
  const { legend, value, options, onChange } = props
  const group = useId()
  return (
    <fieldset className="purposes">
      <legend>{legend}</legend>
      {(Object.keys(options) as Value[]).map((key) => {
        const [name, help] = options[key] ?? []
        return (
          <div key={key} className="purpose">
            <input
              type="radio"
              id={`${group}-${key}`}
              name={group}
              checked={key === value}
              aria-describedby={`${group}-${key}-help`}
              onChange={() => onChange(key)}
            />
            <label htmlFor={`${group}-${key}`}>{name}</label>
            <span id={`${group}-${key}-help`} className="export-note">
              {help}
            </span>
          </div>
        )
      })}
    </fieldset>
  )
}

export const isRange = (range: PageRange | null, pages: number): boolean =>
  !range || (range.from >= 1 && range.from <= range.to && range.to <= pages)

type RangeProps = {
  range: PageRange | null
  pages: number
  onChange: (range: PageRange | null) => void
}

export function RangeFields({ range, pages, onChange }: RangeProps) {
  const id = useId()
  const isGood = isRange(range, pages)
  const field = (key: keyof PageRange) =>
    range && (
      <Field
        label={text[key]}
        type="number"
        min={1}
        max={pages}
        value={range[key] || ''}
        aria-invalid={!isGood}
        aria-describedby={id}
        onChange={(event) => onChange({ ...range, [key]: Math.floor(Number(event.target.value)) })}
      />
    )
  return (
    <div className="range">
      <Select
        label={text.range}
        value={range ? 'some' : 'whole'}
        options={[
          ['whole', text.whole],
          ['some', text.some],
        ]}
        onChange={(value) => onChange(value === 'some' ? { from: 1, to: pages } : null)}
      />
      {field('from')}
      {field('to')}
      <p id={id} role="status" className="range-problem">
        {!isGood && text.badRange(pages)}
      </p>
    </div>
  )
}
