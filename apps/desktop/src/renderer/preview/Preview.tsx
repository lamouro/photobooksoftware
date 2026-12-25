import type { Book, Id } from '@photobook/core'
import { BookOpen, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react'
import { IconButton } from '../ui/IconButton.tsx'
import { Switch } from '../ui/Switch.tsx'
import { PagePainter, type Size, viewsOf, wholeCover } from './pages.ts'
import './Preview.css'
import { previewText as text } from './text.ts'
import { turnPage } from './turn.ts'

type Props = { book: Book; sessionId: Id; startPageId?: Id | null; onClose: () => void }

const steps: Record<string, number> = {
  ArrowLeft: -1,
  PageUp: -1,
  ArrowRight: 1,
  PageDown: 1,
  Home: -Infinity,
  End: Infinity,
}

function useRoom() {
  const place = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState<Size>({ width: 0, height: 0 })
  useEffect(() => {
    const element = place.current
    if (!element) return undefined
    const watcher = new ResizeObserver(([entry]) => {
      if (!entry) return
      const { width, height } = entry.contentRect
      setRoom({ width, height })
    })
    watcher.observe(element)
    return () => watcher.disconnect()
  }, [])
  return { place, room }
}

export function Preview({ book, sessionId, startPageId = null, onClose }: Props) {
  const views = useMemo(() => viewsOf(book), [book])
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      views.findIndex(
        ({ kind, parts }) => kind === 'spread' && parts.some(({ page }) => page.id === startPageId),
      ),
    ),
  )
  const [isFlat, setFlat] = useState(false)
  const [wantsPrint, setWantsPrint] = useState(false)
  const [colors, setColors] = useState<Uint8Array | 'failed' | null>(null)
  const [state, setState] = useState<'drawing' | 'ready' | 'failed'>('drawing')
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const shown = useRef<number | null>(null)
  const { place, room } = useRoom()
  const painter = useMemo(() => new PagePainter(sessionId), [sessionId])
  const last = views.length - 1
  const flat = useMemo(() => wholeCover(book), [book])
  const view = isFlat ? flat : views[Math.min(index, last)]
  const table = wantsPrint && colors instanceof Uint8Array ? colors : null

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    element?.focus()
    void window.exporting.showFullScreen(true)
    return () => {
      element?.close()
      void window.exporting.showFullScreen(false)
    }
  }, [])

  useEffect(() => {
    if (!wantsPrint || colors) return undefined
    let isGone = false
    void window.exporting.printColors().then(
      (found) => {
        if (!isGone) setColors(found)
      },
      () => {
        if (!isGone) setColors('failed')
      },
    )
    return () => {
      isGone = true
    }
  }, [wantsPrint, colors])

  useEffect(() => {
    if (!view || !room.width || !room.height) return undefined
    const fit = Math.min(room.width / view.width, room.height / view.height)
    const size = {
      width: Math.round(view.width * fit * devicePixelRatio),
      height: Math.round(view.height * fit * devicePixelRatio),
    }
    let isGone = false
    const slow = setTimeout(() => setState('drawing'), 300)
    const show = async () => {
      const painted = await painter.paint(book, view, size, table)
      const element = canvas.current
      if (isGone || !element) return
      const before = document.createElement('canvas')
      const from = shown.current
      before.width = element.width
      before.height = element.height
      before.getContext('2d')?.drawImage(element, 0, 0)
      element.width = size.width
      element.height = size.height
      element.style.width = `${size.width / devicePixelRatio}px`
      element.style.height = `${size.height / devicePixelRatio}px`
      element.getContext('2d')?.drawImage(painted, 0, 0)
      const to = isFlat ? null : index
      shown.current = to
      clearTimeout(slow)
      setState('ready')
      const isTurn =
        from !== null &&
        to !== null &&
        from !== to &&
        before.width === element.width &&
        before.height === element.height &&
        !matchMedia('(prefers-reduced-motion: reduce)').matches
      const stage = element.parentElement
      if (isTurn && stage) await turnPage(stage, before, element, to > from)
      const next = views[index + 1]
      if (!isGone && !isFlat && next?.kind === 'spread') await painter.paint(book, next, size, null)
    }
    void show()
      .catch(() => {
        if (!isGone) setState('failed')
      })
      .finally(() => clearTimeout(slow))
    return () => {
      isGone = true
      clearTimeout(slow)
    }
  }, [book, view, views, index, isFlat, room, table, painter])

  function go(step: number): void {
    setFlat(false)
    setIndex((at) => Math.min(last, Math.max(0, at + step)))
  }

  function press(event: KeyboardEvent): void {
    const step = steps[event.key]
    if (!step || (event.target as HTMLInputElement).type === 'range') return
    event.preventDefault()
    go(step)
  }

  if (!view) return null
  const where = text.place(view, book.pages.length)
  return (
    <dialog
      ref={dialog}
      className="preview"
      aria-label={text.title}
      tabIndex={-1}
      onKeyDown={press}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <div className="preview-top">
        <h2>{book.title}</h2>
        <Switch label={text.printColors} checked={wantsPrint} onChange={setWantsPrint} />
        <IconButton
          icon={BookOpen}
          label={text.wholeCover}
          aria-pressed={isFlat}
          onClick={() => setFlat(!isFlat)}
        />
        <IconButton icon={X} label={text.close} onClick={onClose} />
      </div>
      <div className="preview-middle">
        <IconButton
          icon={ChevronLeft}
          label={text.previous}
          disabled={!isFlat && index === 0}
          onClick={() => go(-1)}
        />
        <div ref={place} className="preview-room">
          <div className={`preview-stage preview-${view.kind}`} aria-busy={state === 'drawing'}>
            <canvas ref={canvas} role="img" aria-label={where} />
          </div>
        </div>
        <IconButton
          icon={ChevronRight}
          label={text.next}
          disabled={!isFlat && index === last}
          onClick={() => go(1)}
        />
      </div>
      <div className="preview-bottom">
        <p role="status">{state === 'failed' ? text.failed : where}</p>
        <input
          type="range"
          aria-label={text.slider}
          aria-valuetext={where}
          min={0}
          max={last}
          value={index}
          onChange={(event) => {
            setFlat(false)
            setIndex(event.target.valueAsNumber)
          }}
        />
        <p className="preview-note">
          {state === 'drawing' && text.drawing}
          {state !== 'drawing' &&
            wantsPrint &&
            (colors === 'failed' ? text.colorsFailed : text.colorNote)}
        </p>
      </div>
    </dialog>
  )
}
