import { type RefObject, useCallback, useLayoutEffect, useRef, useState } from 'react'

type View = { columns: number; first: number; rows: number; pitch: number }
type Rows = {
  scroller: RefObject<HTMLDivElement | null>
  inner: RefObject<HTMLDivElement | null>
  columns: number
  from: number
  to: number
  measure: () => void
  reveal: (index: number) => void
}

const spare = 4

export function useRows(total: number): Rows {
  const scroller = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [view, setView] = useState<View>({ columns: 1, first: 0, rows: 0, pitch: 1 })
  const { columns, first, rows, pitch } = view
  const skipped = Math.max(0, Math.min(first, Math.ceil(total / columns) - 1) - spare)
  const isShown = total > 0

  const measure = useCallback(() => {
    if (!scroller.current || !inner.current) return
    const { gridTemplateColumns, gridAutoRows, rowGap } = getComputedStyle(inner.current)
    const height = parseFloat(gridAutoRows) + parseFloat(rowGap)
    const next: View = {
      columns: gridTemplateColumns.split(' ').length,
      first: Math.floor(scroller.current.scrollTop / height),
      rows: Math.ceil(scroller.current.clientHeight / height) + 1,
      pitch: height,
    }
    setView((old) =>
      Object.keys(next).every((key) => old[key as keyof View] === next[key as keyof View])
        ? old
        : next,
    )
  }, [])

  useLayoutEffect(() => {
    measure()
    if (!isShown || !scroller.current) return () => {}
    const observer = new ResizeObserver(measure)
    observer.observe(scroller.current)
    return () => observer.disconnect()
  }, [measure, isShown])

  useLayoutEffect(() => {
    inner.current?.style.setProperty('height', `${Math.ceil(total / columns) * pitch}px`)
    inner.current?.style.setProperty('padding-top', `${skipped * pitch}px`)
  }, [total, columns, pitch, skipped])

  return {
    scroller,
    inner,
    columns,
    from: skipped * columns,
    to: (Math.max(first, skipped) + rows + spare) * columns,
    measure,
    reveal: (index) => {
      const box = scroller.current
      if (!box) return
      const top = Math.floor(index / columns) * pitch
      box.scrollTop = Math.max(top + pitch - box.clientHeight, Math.min(box.scrollTop, top))
      measure()
    },
  }
}
