import type { BookSpec, Layout } from '@photobook/core'
import { findLayout, layouts, photoSlots } from '@photobook/layouts'
import { useId, useState } from 'react'
import { text } from './draft-text.ts'

const counts = [1, 2, 3, 4, 5, 6]
const usualMix = [1, 2, 4, 6]
const margin = 7
const gap = 4
const designs: Record<number, string> = {
  1: 'one-page',
  2: 'two-stacked',
  3: 'three-large-top',
  4: 'four-grid',
  5: 'five-wide-top',
  6: 'six-tall-grid',
}
const wide: Record<number, string> = { 2: 'two-columns', 5: 'five-two-three', 6: 'six-wide-grid' }

function place(start: number, size: number, whole: number): [number, number] {
  const room = whole - 2 * margin
  const from = margin + start * room + (start > 0 ? gap / 2 : 0)
  const to = margin + (start + size) * room - (start + size < 0.99 ? gap / 2 : 0)
  return [from, to - from]
}

type PageProps = { count: number; trim: BookSpec['trim'] }

function PagePicture({ count, trim }: PageProps) {
  const isWide = trim.width > trim.height
  const layout = findLayout(layouts, (isWide && wide[count]) || (designs[count] ?? null)) as Layout
  const height = 100
  const width = (height * trim.width) / trim.height
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="count-picture" aria-hidden>
      <rect className="count-picture-page" width={width} height={height} />
      {photoSlots(layout).map(({ box: [x, y, across, down] }) => {
        const [left, w] = place(x, across, width)
        const [top, h] = place(y, down, height)
        return <rect key={`${x} ${y}`} x={left} y={top} width={w} height={h} rx={1} />
      })}
    </svg>
  )
}

type Props = {
  value: number[]
  trim: BookSpec['trim']
  onChange: (value: number[]) => void
}

export function PerPage({ value, trim, onChange }: Props) {
  const group = useId()
  const [isMix, setIsMix] = useState(value.length > 1)
  const [mix, setMix] = useState(value.length > 1 ? value : usualMix)
  const chooseMix = (next: number[]) => {
    setIsMix(true)
    setMix(next)
    onChange(next)
  }
  return (
    <div className="sort-group">
      <div className="sort-numbers" role="radiogroup" aria-label={text.perPage}>
        {counts.map((count) => (
          <label key={count} className="design-card">
            <input
              type="radio"
              name={group}
              checked={!isMix && value[0] === count}
              onChange={() => {
                setIsMix(false)
                onChange([count])
              }}
            />
            <PagePicture count={count} trim={trim} />
            <span>{count}</span>
          </label>
        ))}
        <label className="design-card sort-mix">
          <input type="radio" name={group} checked={isMix} onChange={() => chooseMix(mix)} />
          <span className="sort-pair">
            {mix.slice(-2).map((count) => (
              <PagePicture key={count} count={count} trim={trim} />
            ))}
          </span>
          <span>{text.mix}</span>
        </label>
      </div>
      {isMix && (
        <fieldset className="sort-ticks">
          <legend>{text.mixUses}</legend>
          {counts.map((count) => (
            <label key={count}>
              <input
                type="checkbox"
                checked={mix.includes(count)}
                disabled={mix.length === 1 && mix.includes(count)}
                onChange={({ target }) =>
                  chooseMix(
                    counts.filter((each) => (each === count ? target.checked : mix.includes(each))),
                  )
                }
              />
              {count}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  )
}
