import {
  addSpread,
  type Command,
  coverSpread,
  deleteSpread,
  duplicateSpread,
  type Id,
  isJoined,
  isWholeSpread,
  moveSpread,
  pageLimits,
  type Spread,
  spreadPages,
  spreadsOf,
  swapSides,
} from '@photobook/core'
import { withCover } from '@photobook/layouts'
import { Bookmark, ChevronDown, ChevronUp, Ellipsis, Lock, StickyNote } from 'lucide-react'
import { type DragEvent, useCallback, useEffect, useRef, useState } from 'react'
import { IconButton } from '../../ui/IconButton.tsx'
import { Menu } from '../../ui/Menu.tsx'
import { commitCover, type Desk } from '../design/desk.ts'
import { text as shared } from '../text.ts'
import { type Scene, shapeOf } from './draw.ts'
import './PageStrip.css'
import { ScenePicture, useStable } from './ScenePicture.tsx'
import { text } from './text.ts'

const dragType = 'application/x-photobook-spread'
type Mark = 'before' | 'after'

type SpreadProps = {
  scene: Scene
  index: number
  sessionId: Id
  isCurrent: boolean
  isTall: boolean
  mark: Mark | undefined
  onOpen: () => void
  onMark: (mark: Mark | null) => void
  onDrop: (from: number, mark: Mark) => void
}

function sideAt({ clientX, currentTarget }: DragEvent): Mark {
  const { left, width } = currentTarget.getBoundingClientRect()
  return clientX < left + width / 2 ? 'before' : 'after'
}

function SpreadButton(props: SpreadProps) {
  const { index, sessionId, isCurrent, isTall, mark, onOpen, onMark, onDrop } = props
  const scene = useStable(props.scene)
  const make = useCallback(() => scene, [scene])
  const button = useRef<HTMLButtonElement>(null)
  const { book } = props.scene
  const pages = spreadPages(props.scene.spread)
  const orders = pages.map(({ order }) => order + 1)
  const chapter = book.chapters.find(({ startPageId }) =>
    pages.some(({ id }) => id === startPageId),
  )
  const hasNote = book.notes.some(({ pageId }) => pages.some(({ id }) => id === pageId))
  const isLocked = pages.some(({ locked }) => locked)
  const details = [
    ...(chapter ? [text.hasChapter(chapter.name)] : []),
    ...(hasNote ? [text.hasNote] : []),
    ...(isLocked ? [text.isLocked] : []),
  ].join(', ')

  useEffect(() => {
    if (isCurrent) button.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [isCurrent])

  return (
    <button
      ref={button}
      type="button"
      className="strip-page"
      aria-label={index < 0 ? text.cover : shared.pages(orders)}
      aria-current={isCurrent ? 'page' : undefined}
      title={details || undefined}
      data-drop={mark}
      draggable={isWholeSpread(props.scene.spread)}
      onDragStart={(event) => event.dataTransfer.setData(dragType, String(index))}
      onDragOver={(event) => {
        if (index < 0 || !event.dataTransfer.types.includes(dragType)) return
        event.preventDefault()
        onMark(sideAt(event))
      }}
      onDragLeave={() => onMark(null)}
      onDrop={(event) => {
        if (index < 0 || !event.dataTransfer.types.includes(dragType)) return
        event.preventDefault()
        onDrop(Number(event.dataTransfer.getData(dragType)), sideAt(event))
      }}
      onClick={onOpen}
    >
      {isTall && (
        <span className="strip-picture">
          <ScenePicture make={make} sessionId={sessionId} shape={shapeOf(scene)} size="strip" />
        </span>
      )}
      <span className="strip-name">
        {index < 0 ? text.cover : shared.shortPages(orders)}
        {isLocked && <Lock aria-hidden className="icon" />}
        {hasNote && <StickyNote aria-hidden className="icon" />}
        {chapter && <Bookmark aria-hidden className="icon" />}
      </span>
    </button>
  )
}

type Props = { desk: Desk }

export function PageStrip({ desk }: Props) {
  const { book, spread, spreadIndex, sessionId, readOnly, commit, open, tell } = desk
  const [isTall, setTall] = useState(true)
  const [mark, setMark] = useState<{ index: number; side: Mark } | null>(null)
  const spreads = spreadsOf(book)
  const last = spreads.length - 1
  const isWhole = isWholeSpread(spread)
  const { least } = pageLimits(book.spec)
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
      {button(coverSpread(book), -1)}
      <nav aria-label={text.strip}>{spreads.map(button)}</nav>
      <div className="strip-tools">
        <Menu
          icon={Ellipsis}
          label={text.actions}
          items={[
            {
              name: text.addBefore,
              disabled: readOnly || spreadIndex < 1,
              onChoose: () => add(spreadIndex),
            },
            {
              name: text.addAfter,
              disabled: readOnly || spreadIndex < 0 || spreadIndex === last,
              onChoose: () => add(spreadIndex + 1),
            },
            { name: text.addEnd, disabled: readOnly, onChoose: () => add(last) },
            {
              name: text.duplicate,
              disabled: readOnly || spreadIndex < 0,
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
        <IconButton
          icon={isTall ? ChevronDown : ChevronUp}
          label={isTall ? text.collapse : text.expand}
          onClick={() => setTall(!isTall)}
        />
      </div>
    </div>
  )
}
