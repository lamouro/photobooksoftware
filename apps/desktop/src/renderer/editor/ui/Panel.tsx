import { type KeyboardEvent, type PointerEvent, type ReactNode, useRef } from 'react'
import './Panel.css'

type Props = { label: string; resizeLabel: string; children: ReactNode }

const widest = 0.6
const steps: Record<string, number> = { ArrowLeft: -16, ArrowRight: 16 }

const widthOf = (element: HTMLElement) => element.getBoundingClientRect().width

export function Panel({ label, resizeLabel, children }: Props) {
  const panel = useRef<HTMLElement>(null)

  function resize(width: number) {
    panel.current?.style.setProperty(
      'width',
      `${Math.min(width, document.documentElement.clientWidth * widest)}px`,
    )
  }

  function drag(event: PointerEvent) {
    if (!panel.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    resize(event.clientX - panel.current.getBoundingClientRect().left)
  }

  function press(event: KeyboardEvent) {
    const step = steps[event.key]
    if (step && panel.current) resize(widthOf(panel.current) + step)
  }

  return (
    <>
      <aside ref={panel} className="panel" aria-label={label}>
        {children}
      </aside>
      <button
        type="button"
        className="panel-edge"
        aria-label={resizeLabel}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={drag}
        onKeyDown={press}
      />
    </>
  )
}
