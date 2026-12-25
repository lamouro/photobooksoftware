import type { Color } from '@photobook/core'
import { toHex } from './hex.ts'
import { Field } from '../ui/Field.tsx'

const channel = (hex: string, index: number) => parseInt(hex.slice(index, index + 2), 16)

type Props = { label: string; color: Color; onChange: (color: Color) => void }

export function ColorField({ label, color, onChange }: Props) {
  return (
    <Field
      type="color"
      label={label}
      value={toHex(color)}
      onChange={({ target: { value } }) =>
        onChange({ space: 'rgb', r: channel(value, 1), g: channel(value, 3), b: channel(value, 5) })
      }
    />
  )
}
