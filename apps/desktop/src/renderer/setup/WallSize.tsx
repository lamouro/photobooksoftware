import { type BookSize, toPoints, wallSides, wallSizes } from '@photobook/core'
import { MeasureField } from '../editor/MeasureField.tsx'
import type { EditorSettings } from '../editor/settings.ts'
import { Select } from '../ui/Select.tsx'
import { text } from './text.ts'

type Trim = BookSize['trim']
type Props = { trim: Trim; units: EditorSettings['units']; onChange: (trim: Trim) => void }

const least = toPoints(wallSides.least, 'in')
const most = toPoints(wallSides.most, 'in')
const own = 'own'
const nameOf = (short: number, long: number) => `${short} × ${long} in`
const sizes = wallSizes.map(([short, long]) => ({
  name: nameOf(short, long),
  short: toPoints(short, 'in'),
  long: toPoints(long, 'in'),
}))

export function WallSize({ trim, units, onChange }: Props) {
  const { width, height } = trim
  const short = Math.min(width, height)
  const long = Math.max(width, height)
  const isWide = width > height
  const usual = sizes.find((size) => size.short === short && size.long === long)
  const side = (key: keyof Trim, label: string) => (
    <MeasureField
      label={label}
      unit={units}
      least={least}
      most={most}
      value={trim[key]}
      onChange={(length) => onChange({ ...trim, [key]: length })}
    />
  )
  return (
    <div className="wall-size">
      <Select
        label={text.wallSize}
        value={usual?.name ?? own}
        options={[
          ...sizes.map(({ name }): [string, string] => [name, name]),
          ...(usual ? [] : [[own, text.ownSize] as [string, string]]),
        ]}
        onChange={(name) => {
          const next = sizes.find((size) => size.name === name)
          if (next)
            onChange(
              isWide
                ? { width: next.long, height: next.short }
                : { width: next.short, height: next.long },
            )
        }}
      />
      <Select
        label={text.direction}
        value={isWide ? 'wide' : 'tall'}
        options={[
          ['tall', text.tall],
          ['wide', text.wide],
        ]}
        onChange={(next) =>
          onChange(
            next === 'wide' ? { width: long, height: short } : { width: short, height: long },
          )
        }
      />
      {side('width', text.width)}
      {side('height', text.height)}
    </div>
  )
}
