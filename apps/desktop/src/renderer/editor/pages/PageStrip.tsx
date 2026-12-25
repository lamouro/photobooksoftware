import {
  addSpread,
  type Command,
  deleteSpread,
  duplicateSpread,
  type Id,
  isJoined,
  isWholeSpread,
  moveSpread,
  pageLimits,
  type Spread,
  spreadIndexOf,
  spreadPages,
  spreadsOf,
  swapSides,
} from '@photobook/core'
import { withCover } from '@photobook/layouts'
import {
  Bookmark,
  Ellipsis,
  Lock,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  StickyNote,
} from 'lucide-react'
import { type DragEvent, useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { draggedPhotos, hasPhotos } from '../../library/dragging.ts'
import { Button } from '../../ui/Button.tsx'
import { IconButton } from '../../ui/IconButton.tsx'
import { Menu } from '../../ui/Menu.tsx'
import { commitCover, type Desk } from '../design/desk.ts'
import { text as shared } from '../text.ts'
import { pageAt } from './aim.ts'
import { type Scene, shapeOf } from './draw.ts'
import './PageStrip.css'
import { ScenePicture, useStable } from './ScenePicture.tsx'
import { text } from './text.ts'

const holdToOpen = 700
const dragType = 'application/x-photobook-spread'
type Mark = 'before' | 'after'

type SpreadProps = {
  scene: Scene
  index: number
  sessionId: Id
  isCurrent: boolean
  isTall: boolean
  mark: Mark | undefined
  aimed: 'left' | 'right' | undefined
  onOpen: () => void
  onMark: (mark: Mark | null) => void
  onDrop: (from: number, mark: Mark) => void
  onAim: (pageId: Id | null) => void
  onPhotos: (photoIds: Id[], pageId: Id) => void
}

function sideAt({ clientY, currentTarget }: DragEvent): Mark {
  const { top, height } = currentTarget.getBoundingClientRect()
  return clientY < top + height / 2 ? 'before' : 'after'
}

function SpreadButton(props: SpreadProps) {
  const { index, sessionId, isCurrent, isTall, mark, aimed } = props
  const { onOpen, onMark, onDrop, onAim, onPhotos } = props
  const scene = useStable(props.scene)
  const make = useCallback(() => scene, [scene])
  const { book } = props.scene
  const pages = spreadPages(props.scene.spread)
  const chapter = book.chapters.find(({ startPageId }) =>
    pages.some(({ id }) => id === startPageId),
  )
  const hasNote = book.notes.some(({ pageId }) => pages.some(({ id }) => id === pageId))
  const { left, right } = props.scene.spread
  const side = left && right ? 'both' : left ? 'left' : 'right'
  const isLocked = pages.some(({ locked }) => locked)
  const details = [
    ...(chapter ? [text.hasChapter(chapter.name)] : []),
    ...(hasNote ? [text.hasNote] : []),
    ...(isLocked ? [text.isLocked] : []),
  ].join(', ')

  return (
    <button
      type="button"
      className={`strip-page strip-${side}`}
      aria-label={shared.pages(pages)}
      aria-current={isCurrent ? 'page' : undefined}
      title={details || undefined}
      data-drop={mark}
      data-aimed={aimed}
      data-page-ids={pages.map(({ id }) => id).join(' ')}
      draggable={isWholeSpread(props.scene.spread)}
      onDragStart={(event) => event.dataTransfer.setData(dragType, String(index))}
      onDragOver={(event) => {
        if (hasPhotos(event)) {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
          onAim(pageAt(event))
          return
        }
        if (!event.dataTransfer.types.includes(dragType)) return
        event.preventDefault()
        onMark(sideAt(event))
      }}
      onDragLeave={() => {
        onMark(null)
        onAim(null)
      }}
      onDrop={(event) => {
        const pageId = pageAt(event)
        if (hasPhotos(event) && pageId) {
          event.preventDefault()
          onAim(null)
          onPhotos(draggedPhotos(event), pageId)
          return
        }
        if (!event.dataTransfer.types.includes(dragType)) return
        event.preventDefault()
        onDrop(Number(event.dataTransfer.getData(dragType)), sideAt(event))
      }}
      onClick={onOpen}
    >
      {isTall && (
        <span className="strip-picture">
          <ScenePicture make={make} sessionId={sessionId} shape={shapeOf(scene)} size="page" />
        </span>
      )}
      <span className="strip-name">
        {shared.shortPages(pages)}
        {isLocked && <Lock aria-hidden className="icon" />}
        {hasNote && <StickyNote aria-hidden className="icon" />}
        {chapter && <Bookmark aria-hidden className="icon" />}
      </span>
    </button>
  )
}

type Props = {
  desk: Desk
  aimedId: Id | null
  onAim: (pageId: Id | null) => void
  onPhotos: (photoIds: Id[], pageId: Id) => void
}

export function PageStrip({ desk, aimedId, onAim, onPhotos }: Props) {
  const { book, spread, spreadIndex, sessionId, readOnly, commit, open, tell } = desk
  const [isTall, setTall] = useState(true)
  const [mark, setMark] = useState<{ index: number; side: Mark } | null>(null)
  const nav = useRef<HTMLElement>(null)
  const spreads = spreadsOf(book)
  const last = spreads.length - 1
  const isWhole = isWholeSpread(spread)
  const { least } = pageLimits(book.spec)
  useEffect(() => {
    const showCurrent = () =>
      nav.current?.children[spreadIndex]?.scrollIntoView({ block: 'nearest' })
    const watcher = new ResizeObserver(showCurrent)
    if (nav.current) watcher.observe(nav.current)
    return () => watcher.disconnect()
  }, [spreadIndex])

  const aimedIndex = aimedId === null ? null : spreadIndexOf(book, aimedId)
  const openAimed = useEffectEvent(() => {
    if (aimedIndex !== null && aimedIndex !== spreadIndex) open(aimedIndex)
  })
  useEffect(() => {
    if (aimedIndex === null) return undefined
    const wait = setTimeout(() => openAimed(), holdToOpen)
    return () => clearTimeout(wait)
  }, [aimedIndex])

  const change = (commands: Command[], name: string, next: number) => {
    if (!commands.length) return
    if (commitCover(desk, withCover(book, commands), name)) open(next)
  }
  const add = (index: number) => {
    const at = Math.min(last, Math.max(1, index))
    change(addSpread(book, at), text.steps.add, at)
  }
  const move = (from: number, to: number) => {
    const target = Math.min(last - 1, Math.max(1, to))
    change(moveSpread(book, from, target), text.steps.move, target)
  }
  const canAdd = !readOnly && !book.wall
  const isLocked = spreadPages(spread).every(({ locked }) => locked)
  const canMove = isWhole && !readOnly

  const button = (shown: Spread, index: number) => (
    <SpreadButton
      key={(shown.right ?? shown.left)?.id}
      scene={{ book, spread: shown }}
      index={index}
      sessionId={sessionId}
      isCurrent={index === spreadIndex}
      isTall={isTall}
      mark={mark?.index === index ? mark.side : undefined}
      aimed={index === aimedIndex ? (shown.left?.id === aimedId ? 'left' : 'right') : undefined}
      onAim={onAim}
      onPhotos={onPhotos}
      onOpen={() => open(index)}
      onMark={(side) => setMark(side && { index, side })}
      onDrop={(from, side) => {
        setMark(null)
        const gap = side === 'after' ? index + 1 : index
        if (!readOnly) move(from, from < gap ? gap - 1 : gap)
      }}
    />
  )

  return (
    <div className={isTall ? 'strip' : 'strip strip-short'}>
      <div className="strip-head">
        {!book.wall && (
          <Button
            kind="quiet"
            aria-current={spreadIndex < 0 ? 'page' : undefined}
            onClick={() => open(-1)}
          >
            {text.cover}
          </Button>
        )}
        <Button
          kind="quiet"
          aria-current={spreadIndex < 0 ? undefined : 'page'}
          onClick={() => open(Math.max(0, spreadIndex))}
        >
          {text.strip}
        </Button>
        <Menu
          icon={Ellipsis}
          label={text.actions}
          items={[
            {
              name: text.addBefore,
              disabled: !canAdd || spreadIndex < 1,
              onChoose: () => add(spreadIndex),
            },
            {
              name: text.addAfter,
              disabled: !canAdd || spreadIndex < 0 || spreadIndex === last,
              onChoose: () => add(spreadIndex + 1),
            },
            { name: text.addEnd, disabled: !canAdd, onChoose: () => add(last) },
            {
              name: text.duplicate,
              disabled: !canAdd || spreadIndex < 0,
              onChoose: () =>
                change(
                  duplicateSpread(book, spread),
                  text.steps.duplicate,
                  Math.min(last, spreadIndex + 1),
                ),
            },
            {
              name: text.remove,
              disabled: !canMove,
              onChoose: () => {
                if (book.pages.length <= least) tell(text.least(least))
                else change(deleteSpread(spread), text.steps.remove, spreadIndex)
              },
            },
            {
              name: text.earlier,
              disabled: !canMove || spreadIndex < 2,
              onChoose: () => move(spreadIndex, spreadIndex - 1),
            },
            {
              name: text.later,
              disabled: !canMove || spreadIndex > last - 2,
              onChoose: () => move(spreadIndex, spreadIndex + 1),
            },
            {
              name: text.swap,
              disabled: !canMove,
              onChoose: () => {
                if (isJoined(spread)) tell(text.joined)
                else change(swapSides(book, spread), text.steps.swap, spreadIndex)
              },
            },
            {
              name: isLocked ? text.unlock : text.lock,
              disabled: readOnly,
              onChoose: () =>
                commit(
                  spreadPages(spread).map(({ id }) => ({
                    type: 'changePage',
                    pageId: id,
                    values: { locked: !isLocked },
                  })),
                  isLocked ? text.steps.unlock : text.steps.lock,
                ),
            },
          ]}
        />
      </div>
      <nav ref={nav} aria-label={text.strip}>
        {spreads.map(button)}
      </nav>
      <div className="strip-foot">
        {!book.wall && (
          <IconButton
            icon={Plus}
            label={text.addEnd}
            words={text.steps.add}
            disabled={readOnly}
            onClick={() => add(last)}
          />
        )}
        <IconButton
          icon={isTall ? PanelLeftClose : PanelLeftOpen}
          label={isTall ? text.collapse : text.expand}
          onClick={() => setTall(!isTall)}
        />
      </div>
    </div>
  )
}
