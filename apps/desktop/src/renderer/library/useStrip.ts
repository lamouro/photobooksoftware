import { type RefObject, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Photo } from '@photobook/core'
import { gap, type Place, placePhotos } from './place-photos.ts'

type Strip = {
  scroller: RefObject<HTMLDivElement | null>
  inner: RefObject<HTMLDivElement | null>
  places: Place[]
  from: number
  to: number
  measure: () => void
  reveal: (index: number) => void
  besides: (index: number, step: number) => number
}

const spare = 400
const scrollbar = 16

export function useStrip(photos: Photo[], height: number): Strip {
  const scroller = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [across, setAcross] = useState(0)
  const [range, setRange] = useState({ from: 0, to: 0 })
  const places = useMemo(() => placePhotos(photos, height, across), [photos, height, across])

  const measure = useCallback(() => {
    const box = scroller.current
    if (!box || !inner.current) return
    const isRow = box.offsetHeight < 2 * height + gap
    const padding = 2 * inner.current.offsetLeft
    setAcross(isRow ? Infinity : box.offsetWidth - padding - scrollbar)
    const [left, right] = [box.scrollLeft - spare, box.scrollLeft + box.offsetWidth + spare]
    const [top, bottom] = [box.scrollTop - spare, box.scrollTop + box.offsetHeight + spare]
    const isNear = ({ x, y, width }: Place) =>
      x + width > left && x < right && y + height > top && y < bottom
    const from = Math.max(0, places.findIndex(isNear))
    const to = places.findLastIndex(isNear) + 1
    setRange((old) => (old.from === from && old.to === to ? old : { from, to }))
  }, [places, height])

  useLayoutEffect(() => {
    const last = places.at(-1)
    const right = places.reduce((most, { x, width }) => Math.max(most, x + width), 0)
    inner.current?.style.setProperty('width', `${right}px`)
    inner.current?.style.setProperty('height', `${last ? last.y + height : 0}px`)
    measure()
    if (!scroller.current) return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(scroller.current)
    return () => observer.disconnect()
  }, [measure, places, height])

  return {
    scroller,
    inner,
    places,
    ...range,
    measure,
    reveal: (index) => {
      const box = scroller.current
      const place = places[index]
      if (!box || !place) return
      const { x, y, width } = place
      box.scrollLeft = Math.max(x + width + 2 * gap - box.clientWidth, Math.min(box.scrollLeft, x))
      box.scrollTop = Math.max(y + height + gap - box.clientHeight, Math.min(box.scrollTop, y))
      measure()
    },
    besides: (index, step) => {
      const here = places[index]
      if (!here) return 0
      const y = here.y + step * (height + gap)
      const row = places.flatMap((place, at) => (place.y === y ? [{ at, x: place.x }] : []))
      return row.reduce(
        (best, next) => (Math.abs(next.x - here.x) < Math.abs(best.x - here.x) ? next : best),
        row[0] ?? { at: index, x: here.x },
      ).at
    },
  }
}
