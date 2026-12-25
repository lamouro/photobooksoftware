import type { Color } from '@photobook/core'
import { toRgb } from '@photobook/render'
import { Field } from '../ui/Field.tsx'

export const toHex = (color: Color): string =>
  `#${toRgb(color)
    .map((channel) => Math.round(channel).toString(16).padStart(2, '0'))
    .join('')}`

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
