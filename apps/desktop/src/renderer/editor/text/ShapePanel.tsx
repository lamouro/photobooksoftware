import type { Color, Line, Shape } from '@photobook/core'
import { Select } from '../../ui/Select.tsx'
import { Slider } from '../../ui/Slider.tsx'
import { Switch } from '../../ui/Switch.tsx'
import { ColorField } from '../ColorField.tsx'
import { MeasureField } from '../MeasureField.tsx'
import { Section } from '../Section.tsx'
import { text } from '../text.ts'
import { words } from './words.ts'

const black: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 100 }
const gray: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 20 }
const [thinnest, thickest] = [0.25, 72]
const shapes = [
  ['rectangle', text.shapes.rectangle],
  ['oval', text.shapes.oval],
] as const
const places = Object.entries(text.borderPlaces) as ['inside' | 'outside', string][]

type ShapeProps = {
  shapes: Shape[]
  precise: boolean
  onChange: (values: Partial<Pick<Shape, 'shape' | 'fill' | 'border'>>, slide?: string) => void
}

export function ShapePanel({ shapes: [shape], precise, onChange }: ShapeProps) {
  if (!shape) return null
  const { border } = shape
  return (
    <Section title={words.shape}>
      <Select
        label={words.shape}
        value={shape.shape}
        options={shapes}
        onChange={(chosen) => onChange({ shape: chosen })}
      />
      <Switch
        label={words.hasFill}
        checked={shape.fill !== null}
        onChange={(isOn) => onChange({ fill: isOn ? gray : null })}
      />
      {shape.fill && (
        <ColorField
          label={words.fill}
          color={shape.fill}
          onChange={(fill) => onChange({ fill }, 'fill')}
        />
      )}
      <Slider
        label={text.border}
        min={0}
        max={36}
        step={0.5}
        value={border?.width ?? 0}
        show={text.points}
        onChange={(width) =>
          onChange(
            { border: width ? { color: black, position: 'inside', ...border, width } : null },
            'border',
          )
        }
      />
      {border && (
        <ColorField
          label={text.borderColor}
          color={border.color}
          onChange={(color) => onChange({ border: { ...border, color } }, 'border color')}
        />
      )}
      {border && (precise || border.position !== 'inside') && (
        <Select
          label={text.borderPlace}
          value={border.position}
          options={places}
          onChange={(position) => onChange({ border: { ...border, position } })}
        />
      )}
    </Section>
  )
}

type LineProps = {
  lines: Line[]
  onChange: (values: Partial<Pick<Line, 'color' | 'thickness'>>, slide?: string) => void
}

export function LinePanel({ lines: [line], onChange }: LineProps) {
  if (!line) return null
  return (
    <Section title={words.line}>
      <div className="pairs">
        <MeasureField
          label={words.thickness}
          unit="pt"
          least={0}
          value={line.thickness}
          onChange={(thickness) =>
            onChange({ thickness: Math.min(thickest, Math.max(thinnest, thickness)) })
          }
        />
        <ColorField
          label={words.lineColor}
          color={line.color}
          onChange={(color) => onChange({ color }, 'line color')}
        />
      </div>
    </Section>
  )
}
