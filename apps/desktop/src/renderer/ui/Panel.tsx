import { type PointerEvent, type ReactNode, useEffect, useRef } from 'react'
import './Panel.css'

type Props = { isTall: boolean; children: ReactNode }

const tallest = 0.6

export function Panel({ isTall, children }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const height = isTall ? 'min(var(--tall-strip), 40vh)' : 'var(--strip-height)'
    panel.current?.style.setProperty('height', height)
  }, [isTall])

  function drag({ clientY, currentTarget, pointerId }: PointerEvent) {
    if (!panel.current || !currentTarget.hasPointerCapture(pointerId)) return
    const height = clientY - panel.current.getBoundingClientRect().top
    const most = document.documentElement.clientHeight * tallest
    panel.current.style.setProperty('height', `${Math.min(height, most)}px`)
  }

  return (
    <div ref={panel} className="panel">
      {children}
      <div
        aria-hidden
        className="panel-edge"
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={drag}
      />
    </div>
  )
}
