import {
  type Axis,
  bleedBox,
  type Book,
  type Box,
  corners,
  coverGeometry,
  crisp,
  fromPoints,
  gridBoxes,
  guidesOn,
  handlePoint,
  handles,
  pageLeft,
  type PageObject,
  points,
  type Point,
  rulerMarks,
  sheetOf,
  safeBox,
  type SnapMark,
  type Spread,
  spreadPages,
  toScreen,
  toSpread,
  trimBox,
  type Turned,
  turnPoint,
  type View,
} from '@photobook/core'
import { Fragment, type ReactNode } from 'react'
import { Circle, Group, Label, Line, Rect, Tag, Text } from 'react-konva'
import type { Colors } from './resources.ts'
import type { EditorSettings } from './settings.ts'
import { text } from './text.ts'

export type Look = { view: View; ratio: number; colors: Colors }
type Area = { width: number; height: number }

export const rulerSize = 20
const font = "'Segoe UI Variable', 'Segoe UI', system-ui"
const safeLabel = 58
const turnReach = 24

export const turnHandle = (box: Turned, scale: number): Point =>
  turnPoint({ x: box.x + box.width / 2, y: box.y - turnReach / scale }, box.angle, {
    x: box.x + box.width / 2,
    y: box.y + box.height / 2,
  })

const crispPoint = ({ view, ratio }: Look, point: Point): Point => {
  const { x, y } = toScreen(view, point)
  return { x: crisp(x, ratio), y: crisp(y, ratio) }
}

function GuideBox({
  box,
  color,
  name,
  look,
}: {
  box: Box
  color: string
  name: string
  look: Look
}) {
  const from = crispPoint(look, box)
  const to = crispPoint(look, { x: box.x + box.width, y: box.y + box.height })
  return (
    <Rect
      name={name}
      x={from.x}
      y={from.y}
      width={to.x - from.x}
      height={to.y - from.y}
      stroke={color}
      strokeWidth={1}
    />
  )
}

export function Chip({
  x,
  y,
  words,
  fill,
  colors,
}: {
  x: number
  y: number
  words: string
  fill: string
  colors: Colors
}) {
  return (
    <Label x={x} y={y}>
      <Tag fill={fill} cornerRadius={2} />
      <Text text={words} fontSize={12} fontFamily={font} padding={2} fill={colors['guide-label']} />
    </Label>
  )
}

function straight(axis: Axis, at: number, from: number, to: number, look: Look): number[] {
  const [a, b] =
    axis === 'x'
      ? [
          { x: at, y: from },
          { x: at, y: to },
        ]
      : [
          { x: from, y: at },
          { x: to, y: at },
        ]
  const [start, end] = [crispPoint(look, a), crispPoint(look, b)]
  return [start.x, start.y, end.x, end.y]
}

function CoverGuides({ book, look }: { book: Book; look: Look }) {
  const { colors, view } = look
  const { sheet, panels, safe, shown, hinge, barcode } = coverGeometry(book)
  const { trim } = sheet
  const outer = bleedBox(sheet)
  const top = toScreen(view, outer)
  const bottom = toScreen(view, { x: outer.x, y: outer.y + outer.height })
  const isWide = panels.front.width * view.scale > 160
  const chip = (x: number, y: number, words: string, color: keyof Colors) => (
    <Chip key={`${words} ${x}`} x={x} y={y} words={words} fill={colors[color]} colors={colors} />
  )
  const hinges = hinge ? [panels.spine.x - hinge, panels.front.x + hinge] : []
  const isTight = panels.spine.width * view.scale < 40
  return (
    <Group>
      <GuideBox name="bleed" box={outer} color={colors['guide-bleed']} look={look} />
      <GuideBox
        name="trim"
        box={{ x: 0, y: 0, ...trim }}
        color={colors['guide-trim']}
        look={look}
      />
      {shown.map((name) => (
        <GuideBox
          key={name}
          name="safe"
          box={safe[name]}
          color={colors['guide-safe']}
          look={look}
        />
      ))}
      {shown.slice(1).map((name) => (
        <Line
          key={name}
          name="fold"
          points={straight('x', panels[name].x, 0, trim.height, look)}
          stroke={colors['guide-fold']}
          strokeWidth={1}
        />
      ))}
      {hinges.map((at) => (
        <Line
          key={at}
          name="hinge"
          points={straight('x', at, 0, trim.height, look)}
          stroke={colors['guide-fold']}
          strokeWidth={1}
          dash={[4, 3]}
        />
      ))}
      <GuideBox name="barcode" box={barcode} color={colors['guide-fold']} look={look} />
      {isWide && (
        <>
          {shown.map((name) => {
            const { x, width } = panels[name]
            const middle = toScreen(view, { x: x + width / 2, y: 0 }).x
            return chip(middle - 18, top.y - 22, text.panels[name], 'guide-trim')
          })}
          {chip(top.x, bottom.y + 4, text.marks.bleed, 'guide-bleed')}
          {chip(
            toScreen(view, panels.front).x + (isTight ? 4 : -14),
            bottom.y + 4,
            text.marks.fold,
            'guide-fold',
          )}
          {hinges
            .slice(0, 1)
            .map((at) =>
              chip(
                toScreen(view, { x: at, y: 0 }).x - 42,
                bottom.y + 4,
                text.marks.hinge,
                'guide-fold',
              ),
            )}
          {chip(
            toScreen(view, { x: safe.front.x + safe.front.width, y: 0 }).x - safeLabel,
            bottom.y + 4,
            text.marks.safe,
            'guide-safe',
          )}
          {chip(
            toScreen(view, barcode).x,
            toScreen(view, barcode).y,
            text.marks.barcode,
            'guide-fold',
          )}
        </>
      )}
    </Group>
  )
}

type GuidesProps = { book: Book; spread: Spread; look: Look; size: Area; precise: boolean }

export function Guides({ book, spread, look, size, precise }: GuidesProps) {
  const { colors, view } = look
  const pages = spreadPages(spread)
  const grid = precise && book.guides?.grid.shown ? book.guides.grid : null
  const [first] = pages
  if (!first) return null
  if (first.kind === 'cover') return <CoverGuides book={book} look={look} />
  const isPair = pages.length === 2
  const outer = pages.map((page) => {
    const sheet = sheetOf(book, page)
    const box = bleedBox(sheet)
    const left = pageLeft(book, page)
    const start = isPair && left === 0 ? 0 : box.x + left
    const end = isPair && left < 0 ? 0 : box.x + left + box.width
    return { ...box, x: start, width: end - start }
  })
  const trim = trimBox(book, first)
  const [corner] = outer
  const top = toScreen(view, { x: trim.x, y: corner?.y ?? 0 })
  const safe = safeBox(book, pages.at(-1) ?? first)
  const safeAt = toScreen(view, { x: safe.x + safe.width, y: 0 })
  const fold = toScreen(view, { x: 0, y: (corner?.y ?? 0) + (corner?.height ?? 0) })
  const below = { x: top.x, y: fold.y }
  const pageWidth = trim.width * view.scale
  const hasBleed = corner !== undefined && corner.height > trim.height
  const hasLabels = pageWidth > 240
  return (
    <Group>
      {grid &&
        pages.flatMap((page) =>
          gridBoxes(trimBox(book, page), grid).map((box, index) => (
            <GuideBox
              key={`${page.id} ${index}`}
              name="grid"
              box={box}
              color={colors['guide-grid']}
              look={look}
            />
          )),
        )}
      {hasBleed &&
        outer.map((box) => (
          <GuideBox key={box.x} name="bleed" box={box} color={colors['guide-bleed']} look={look} />
        ))}
      {pages.map((page) => (
        <Fragment key={page.id}>
          <GuideBox
            name="trim"
            box={trimBox(book, page)}
            color={colors['guide-trim']}
            look={look}
          />
          <GuideBox
            name="safe"
            box={safeBox(book, page)}
            color={colors['guide-safe']}
            look={look}
          />
        </Fragment>
      ))}
      {isPair && (
        <Line
          name="fold"
          points={straight('x', 0, 0, trim.height, look)}
          stroke={colors['guide-fold']}
          strokeWidth={1}
        />
      )}
      {precise &&
        guidesOn(book, spread).map(({ pageId, index, axis, at }) => (
          <GuideLine
            key={`${pageId} ${axis} ${index} ${at}`}
            guide={{ axis, at }}
            look={look}
            size={size}
          />
        ))}
      {hasLabels && (
        <>
          <Chip
            x={top.x}
            y={top.y - 20}
            words={text.marks.trim}
            fill={colors['guide-trim']}
            colors={colors}
          />
          {hasBleed && (
            <Chip
              x={below.x}
              y={below.y + 4}
              words={text.marks.bleed}
              fill={colors['guide-bleed']}
              colors={colors}
            />
          )}
          <Chip
            x={safeAt.x - safeLabel}
            y={below.y + 4}
            words={text.marks.safe}
            fill={colors['guide-safe']}
            colors={colors}
          />
          {isPair && (
            <Chip
              x={fold.x - 16}
              y={fold.y + 4}
              words={text.marks.fold}
              fill={colors['guide-fold']}
              colors={colors}
            />
          )}
        </>
      )}
    </Group>
  )
}

const outlineOf = (box: Turned, view: View): number[] =>
  corners(box).flatMap((corner) => {
    const { x, y } = toScreen(view, corner)
    return [x, y]
  })

export function Outline({
  box,
  look,
  dashed = false,
  width = 1,
}: {
  box: Turned
  look: Look
  dashed?: boolean
  width?: number
}) {
  return (
    <Line
      closed
      points={outlineOf(box, look.view)}
      stroke={look.colors.accent}
      strokeWidth={width}
      dash={dashed ? [4, 3] : []}
    />
  )
}

function TurnHandle({ box, look: { view, colors } }: { box: Turned; look: Look }) {
  const top = toScreen(view, handlePoint(box, { x: 0, y: -1 }))
  const turn = toScreen(view, turnHandle(box, view.scale))
  return (
    <>
      <Line points={[top.x, top.y, turn.x, turn.y]} stroke={colors.accent} strokeWidth={1} />
      <Circle {...turn} radius={5} fill={colors.surface} stroke={colors.accent} strokeWidth={1.5} />
    </>
  )
}

export function Handles({
  box,
  look,
  only,
  grip,
}: {
  box: Turned
  look: Look
  only: PageObject | null
  grip: boolean
}) {
  const { view, colors } = look
  const middle = toScreen(view, { x: box.x + box.width / 2, y: box.y + box.height / 2 })
  const paint = { fill: colors.surface, stroke: colors.accent, strokeWidth: 1.5 }
  return (
    <Group>
      <TurnHandle box={box} look={look} />
      {handles
        .filter(({ y }) => only?.kind !== 'line' || y === 0)
        .map((handle) => {
          const { x, y } = toScreen(view, handlePoint(box, handle))
          return (
            <Rect
              key={`${handle.x} ${handle.y}`}
              x={x}
              y={y}
              width={9}
              height={9}
              offsetX={4.5}
              offsetY={4.5}
              rotation={box.angle}
              {...paint}
            />
          )
        })}
      {grip && (
        <>
          <Circle x={middle.x} y={middle.y} radius={12} opacity={0.9} {...paint} />
          <Line
            points={[-5, 0, 5, 0, 2, -3, 5, 0, 2, 3]}
            x={middle.x}
            y={middle.y - 2}
            stroke={colors.accent}
            strokeWidth={1.5}
          />
          <Line
            points={[5, 0, -5, 0, -2, -3, -5, 0, -2, 3]}
            x={middle.x}
            y={middle.y + 4}
            stroke={colors.accent}
            strokeWidth={1.5}
          />
        </>
      )}
    </Group>
  )
}

export function Marks({
  marks,
  look,
  units,
}: {
  marks: SnapMark[]
  look: Look
  units: EditorSettings['units']
}) {
  const { colors } = look
  const ordered = [...marks].toSorted((a, b) => b.kind.localeCompare(a.kind))
  return ordered.map((mark) => {
    if (mark.kind === 'line') {
      const line = straight(mark.axis, mark.at, mark.from, mark.to, look)
      const words = text.snapped[mark.snappedTo]
      const [x = 0, y = 0] = line
      return (
        <Fragment key={`line ${mark.axis} ${mark.at}`}>
          <Line points={line} stroke={colors.snap} strokeWidth={1} />
          {words && <Chip x={x + 4} y={y + 4} words={words} fill={colors.snap} colors={colors} />}
        </Fragment>
      )
    }
    const line = straight(mark.axis === 'x' ? 'y' : 'x', mark.at, mark.from, mark.to, look)
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = line
    const tick = mark.axis === 'x' ? { x: 0, y: 4 } : { x: 4, y: 0 }
    const length = fromPoints(mark.to - mark.from, units)
    return (
      <Fragment key={`gap ${mark.axis} ${mark.from} ${mark.at}`}>
        <Line points={line} stroke={colors.snap} strokeWidth={1} />
        {[
          [x1, y1],
          [x2, y2],
        ].map(([x = 0, y = 0]) => (
          <Line
            key={`${x} ${y}`}
            points={[x - tick.x, y - tick.y, x + tick.x, y + tick.y]}
            stroke={colors.snap}
            strokeWidth={1}
          />
        ))}
        <Chip
          x={(x1 + x2) / 2 + 4}
          y={(y1 + y2) / 2 + 4}
          words={`${Number(length.toFixed(2))} ${units}`}
          fill={colors.snap}
          colors={colors}
        />
      </Fragment>
    )
  })
}

type RulersProps = {
  book: Book
  spread: Spread
  look: Look
  size: Area
  units: EditorSettings['units']
}

export function Rulers({ book, spread, look, size, units }: RulersProps): ReactNode {
  const { colors, view, ratio } = look
  const pages = spreadPages(spread)
  const start = toSpread(view, { x: 0, y: 0 })
  const end = toSpread(view, { x: size.width, y: size.height })
  const trim = book.spec.trim
  const across = pages.flatMap((page, index) => {
    const left = pageLeft(book, page)
    const from = index ? left : start.x
    const to = pages.length === 2 && !index ? left + trim.width - 0.01 : end.x
    return rulerMarks(from - left, to - left, points[units], view.scale).map((mark) => ({
      ...mark,
      at: mark.at + left,
    }))
  })
  const down = rulerMarks(start.y, end.y, points[units], view.scale)
  const tick = (label: string | null) => (label ? 0 : rulerSize - 5)
  return (
    <Group>
      <Rect width={size.width} height={rulerSize} fill={colors['surface-2']} />
      <Rect width={rulerSize} height={size.height} fill={colors['surface-2']} />
      {across.map(({ at, label }) => {
        const x = crisp(toScreen(view, { x: at, y: 0 }).x, ratio)
        return (
          x > rulerSize && (
            <Fragment key={at}>
              <Line
                points={[x, tick(label), x, rulerSize]}
                stroke={colors['text-2']}
                strokeWidth={1}
              />
              {label && (
                <Text
                  x={x + 3}
                  y={2}
                  text={label}
                  fontSize={12}
                  fontFamily={font}
                  fill={colors['text-2']}
                />
              )}
            </Fragment>
          )
        )
      })}
      {down.map(({ at, label }) => {
        const y = crisp(toScreen(view, { x: 0, y: at }).y, ratio)
        return (
          y > rulerSize && (
            <Fragment key={at}>
              <Line
                points={[tick(label), y, rulerSize, y]}
                stroke={colors['text-2']}
                strokeWidth={1}
              />
              {label && (
                <Text
                  x={2}
                  y={y + 2}
                  text={label}
                  fontSize={12}
                  fontFamily={font}
                  fill={colors['text-2']}
                />
              )}
            </Fragment>
          )
        )
      })}
      <Rect width={rulerSize} height={rulerSize} fill={colors['surface-2']} />
      <Line
        points={[0, rulerSize - 0.5, size.width, rulerSize - 0.5]}
        stroke={colors.line}
        strokeWidth={1}
      />
      <Line
        points={[rulerSize - 0.5, 0, rulerSize - 0.5, size.height]}
        stroke={colors.line}
        strokeWidth={1}
      />
    </Group>
  )
}

export const CropHandles = ({ box, look }: { box: Turned; look: Look }) => (
  <Group>
    <Outline box={box} look={look} width={2} />
    <TurnHandle box={box} look={look} />
  </Group>
)

export function GuideLine({
  guide: { axis, at },
  look,
  size,
}: {
  guide: { axis: Axis; at: number }
  look: Look
  size: Area
}) {
  const start = toSpread(look.view, { x: 0, y: 0 })
  const end = toSpread(look.view, { x: size.width, y: size.height })
  const [from, to] = axis === 'x' ? [start.y, end.y] : [start.x, end.x]
  return (
    <Line
      name="guide"
      points={straight(axis, at, from, to, look)}
      stroke={look.colors['guide-own']}
      strokeWidth={1}
    />
  )
}
