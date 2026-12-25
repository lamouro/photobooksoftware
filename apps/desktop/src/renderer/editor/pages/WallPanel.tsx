import { toPoints, type Wall, writeMeasure } from '@photobook/core'
import { changeWall } from '@photobook/layouts'
import { Select } from '../../ui/Select.tsx'
import { Slider } from '../../ui/Slider.tsx'
import { ColorField } from '../ColorField.tsx'
import { type Desk, sliding } from '../design/desk.ts'
import { Section } from '../Section.tsx'
import { text } from './text.ts'

type Props = { desk: Desk; wall: Wall }
const edges = Object.entries(text.wallEdges) as [Wall['edge'], string][]
const step = toPoints(0.125, 'in')

export function WallPanel({ desk, wall }: Props) {
  const { units, commit, latest } = desk
  const { edge, depth, turn, color } = wall
  const change = (values: Partial<Wall>, slide?: string) => {
    const book = latest()
    const [page] = book.pages
    if (page) {
      const next = { ...(book.wall ?? wall), ...values }
      commit(changeWall(book, page, next), text.steps.wall, slide ? sliding(slide) : {})
    }
  }
  const measure = (key: 'depth' | 'turn', least: number, most: number) => (
    <Slider
      label={text[key]}
      min={toPoints(least, 'in')}
      max={toPoints(most, 'in')}
      step={step}
      value={wall[key]}
      show={(value) => writeMeasure(value, units)}
      onChange={(value) => change({ [key]: value }, `wall ${key}`)}
    />
  )

  return (
    <Section title={text.wall}>
      <Select
        label={text.wallEdge}
        value={edge}
        options={edges}
        onChange={(next) => change({ edge: next })}
      />
      <p className="hint">{text.wallHelp[edge]}</p>
      {edge !== 'none' && (
        <>
          {measure('depth', 0.5, 2.5)}
          {measure('turn', 0, 1.5)}
          <p className="hint">{text.wallReach(writeMeasure(depth + turn, units))}</p>
        </>
      )}
      {edge === 'color' && (
        <ColorField
          label={text.wallColor}
          color={color}
          onChange={(next) => change({ color: next }, 'wall color')}
        />
      )}
    </Section>
  )
}
