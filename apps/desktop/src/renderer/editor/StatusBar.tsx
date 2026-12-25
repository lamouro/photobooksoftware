import {
  applyCommands,
  type Book,
  densityLimits,
  fullSize,
  printQuality,
  type Spread,
  spreadObjects,
  spreadPages,
  spreadAt,
  spreadsOf,
  type View,
} from '@photobook/core'
import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  Maximize,
  RectangleVertical,
  Ruler,
  Scissors,
  TriangleAlert,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { type ReactNode, useSyncExternalStore } from 'react'
import type { Cropping } from './Canvas.tsx'
import type { Live, Preview } from './preview.ts'
import { text } from './text.ts'
import { Button } from '../ui/Button.tsx'
import { IconButton } from '../ui/IconButton.tsx'

type Props = {
  book: Book
  spread: Spread
  spreadIndex: number
  view: View
  live: Live<Preview | null>
  cropping: Cropping | null
  guidesShown: boolean
  trimmed: boolean
  more: ReactNode
  onTurn: (by: 1 | -1) => void
  onScale: (scale: number) => void
  onFit: (what: 'spread' | 'page') => void
  onGuides: () => void
  onTrimmed: () => void
}

function worstQuality(book: Book, spread: Spread, cropping: Cropping | null) {
  const levels = spreadObjects(book, spread).flatMap(({ object }) => {
    const photo =
      object.kind === 'photo' && object.photoId ? book.photos[object.photoId] : undefined
    if (!photo || object.kind !== 'photo' || object.hidden) return []
    const crop = cropping?.id === object.id ? cropping.crop : object.crop
    return [printQuality(photo, object, crop, densityLimits(book.spec)).level]
  })
  const low = levels.filter((level) => level !== 'good').length
  const level = levels.includes('poor') ? 'poor' : low ? 'fair' : 'good'
  return { low, level } as const
}

const icons = { good: CircleCheck, fair: TriangleAlert, poor: CircleAlert }

export function StatusBar(props: Props) {
  const { book, spread, spreadIndex, view } = props
  const preview = useSyncExternalStore(props.live.subscribe, props.live.get)
  const live = preview?.commands.length ? applyCommands(book, preview.commands) : book
  const { low, level } = worstQuality(live, spreadAt(live, spreadIndex) ?? spread, props.cropping)
  const QualityIcon = icons[level]
  const last = spreadsOf(book).length - 1
  return (
    <footer className="status-bar">
      <IconButton
        icon={ChevronLeft}
        label={text.previousSpread}
        disabled={spreadIndex < (book.wall ? 1 : 0)}
        onClick={() => props.onTurn(-1)}
      />
      <span>{spreadIndex < 0 ? text.cover : text.pages(spreadPages(spread))}</span>
      <IconButton
        icon={ChevronRight}
        label={text.nextSpread}
        disabled={spreadIndex === last}
        onClick={() => props.onTurn(1)}
      />
      <output className={`quality quality-${level}`}>
        <QualityIcon aria-hidden className="icon" />
        {low ? text.lowQuality(low) : text.noWarnings}
      </output>
      {props.more}
      <span className="space" />
      <IconButton
        icon={Ruler}
        label={text.guides}
        aria-pressed={props.guidesShown}
        onClick={props.onGuides}
      />
      <IconButton
        icon={Scissors}
        label={text.trimmed}
        aria-pressed={props.trimmed}
        onClick={props.onTrimmed}
      />
      <IconButton
        icon={RectangleVertical}
        label={text.fitPage}
        onClick={() => props.onFit('page')}
      />
      <IconButton icon={Maximize} label={text.fitSpread} onClick={() => props.onFit('spread')} />
      <IconButton
        icon={ZoomOut}
        label={text.zoomOut}
        onClick={() => props.onScale(view.scale / 1.25)}
      />
      <Button
        kind="quiet"
        aria-label={`${text.zoom} ${text.percent(view.scale / fullSize)}`}
        title={text.fullSize}
        onClick={() => props.onScale(fullSize)}
      >
        {text.percent(view.scale / fullSize)}
      </Button>
      <IconButton
        icon={ZoomIn}
        label={text.zoomIn}
        onClick={() => props.onScale(view.scale * 1.25)}
      />
    </footer>
  )
}
