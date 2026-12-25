import { readMeasure, type Unit, writeMeasure } from '@photobook/core'
import { useState } from 'react'
import { text } from './text.ts'
import { Field } from '../ui/Field.tsx'

type Props = {
  label: string
  value: number | null
  unit: Unit | null
  least?: number
  most?: number
  empty?: string
  disabled?: boolean
  onChange: (value: number) => void
  onClear?: () => void
}

const written = (value: number | null, unit: Unit | null) => {
  if (value === null) return ''
  return unit ? writeMeasure(value, unit) : text.degrees(value)
}

export function MeasureField({
  label,
  value,
  unit,
  least = -Infinity,
  most = Infinity,
  empty,
  disabled = false,
  onChange,
  onClear,
}: Props) {
  const [typed, setTyped] = useState<string | null>(null)
  const read = (words: string) => {
    const found = readMeasure(words, unit)
    return found !== null && found >= least && found <= most ? found : null
  }
  const isBad = typed !== null && typed.trim() !== '' && read(typed) === null

  function commit() {
    if (typed === null) return
    const found = read(typed)
    if (!typed.trim() && onClear) onClear()
    if (found !== null && typed !== written(value, unit)) onChange(found)
    if (!isBad) setTyped(null)
  }

  return (
    <Field
      label={label}
      value={typed ?? written(value, unit)}
      disabled={disabled}
      aria-invalid={isBad}
      {...(empty && { placeholder: empty })}
      {...(isBad && { help: text.badMeasure })}
      onChange={(event) => setTyped(event.target.value)}
      onBlur={() => {
        commit()
        setTyped(null)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit()
        if (event.key !== 'Escape') return
        event.stopPropagation()
        setTyped(null)
      }}
    />
  )
}
