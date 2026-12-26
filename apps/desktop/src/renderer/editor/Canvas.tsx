import {
  addGuide,
  angleBetween,
  applyCommands,
  type Axis,
  type Book,
  boxOf,
  center,
  changeOnSpread,
  type Command,
  type Crop,
  foldBand,
  frameAt,
  type Handle,
  handlePoint,
  handles,
  holds,
  type Id,
  type Page,
  type PageObject,
  pageUnder,
  panCrop,
  type PhotoFrame,
  type PlacedGuide,
  guidesOn,
  type Point,
  type Spread,
  spreadAt,
  spreadIndexOf,
  sheetOf,
  spreadPages,
  straightenCrop,
  swapPhotos,
  toScreen,
  toSpread,
  turnPoint,
  type View,
  zoomAt,
  zoomCrop,
} from '@photobook/core'
import { describePage } from '@photobook/render'
import {
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { flushSync } from 'react-dom'
import { Layer, Rect, Stage } from 'react-konva'
import {
  byGroup,
  type Gesture,
  guideGesture,
  type Keys,
  marqueeGesture,
  movable,
  moveGesture,
  objectsOn,
  resizeGesture,
  type Scene,
  swapGesture,
  turnGesture,
} from './gestures.ts'
import { fonts } from '../fonts.ts'
import { draggedPhotos, hasFiles, hasPhotos, hasUse } from '../library/dragging.ts'
import {
  CropHandles,
  GuideLine,
  Guides,
  Handles,
  Marks,
  Outline,
  Rulers,
  rulerSize,
  turnHandle,
} from './Overlay.tsx'
import { PageShape } from './PageShape.tsx'
import { pageAt } from './pages/aim.ts'
import { type PhotoAddress, usePictures } from './pictures.ts'
import { type Live, type Preview, previewOn, usePreview } from './preview.ts'
import { useColors, usePixelRatio } from './resources.ts'
import { type EditorSettings, snapSettings } from './settings.ts'
import { text } from './text.ts'
import { drawnBox, emptyBoxes } from './text/boxes.ts'
import { LinkLines } from './text/LinkLines.tsx'
import { focusText, type TextKeys, TypingLayer } from './text/TypingLayer.tsx'
import type { Typing } from './text/useTyping.ts'
import { words } from './text/words.ts'

export type Cropping = { id: Id; crop: Crop }
export type Size = { width: number; height: number }
type StepName = keyof typeof text.steps

type Props = {
  book: Book
  drawable: Book | null
  typing: Typing
  textKeys: TextKeys
  spread: Spread
  view: View
  size: Size
  selection: Id[]
  inside: Id | null
  cropping: Cropping | null
  settings: EditorSettings
  guidesShown: boolean
  precise: boolean
  trimmed: boolean
  guidesForAll: boolean
  live: Live
  address: PhotoAddress
  children: ReactNode
  onSize: (size: Size) => void
  onView: (view: View) => void
  onSelect: (ids: Id[], inside: Id | null) => void
  onCrop: (cropping: Cropping | null) => void
  onAcceptCrop: () => void
  onCommit: (commands: Command[], name: StepName | (string & {}), selection?: Id[]) => void
  onDrop: (photoIds: Id[], at: Point) => void
  onAim: (pageId: Id | null) => void
  onMove: (frameId: Id, pageId: Id, overId: Id | null) => void
  onUse: (at: Point) => void
  onDropFiles: (files: FileList, at: Point) => void
}

type Active = {
  madeOn: Page[]
  name: StepName | (string & {}) | null
  from: Point
  gesture: Gesture | null
  pan: View | null
  isMoving: boolean
  photo?: Id | null
  isInText?: boolean
  release: (() => void) | null
}

const startAfter = 3
const restBeforeReading = 100
const reach = 12
const repeatWithin = 500
const lineReach = 4
const noPoint: Point = { x: 0, y: 0 }

const keysOf = (event: { shiftKey: boolean; altKey: boolean; ctrlKey: boolean }): Keys => ({
  shift: event.shiftKey,
  alt: event.altKey,
  ctrl: event.ctrlKey,
})

const near = (a: Point, b: Point, within: number) => Math.hypot(a.x - b.x, a.y - b.y) <= within

const cursorOf = (handle: Handle, angle: number): string => {
  const names = ['ew', 'nwse', 'ns', 'nesw']
  const turned = (Math.atan2(handle.y, handle.x) * 180) / Math.PI + angle
  return names[((Math.round(turned / 45) % 4) + 4) % 4] ?? 'ew'
}

export function Canvas(props: Props) {
  const { book, spread, view, size, selection, inside, cropping, settings, live, precise } = props
  const { drawable, typing } = props
  const wrapper = useRef<HTMLDivElement>(null)
  const active = useRef<Active | null>(null)
  const firstPress = useRef({ time: -Infinity, point: noPoint, at: noPoint, view: props.view })
  const [isSpaceHeld, setSpaceHeld] = useState(false)
  const [dropTarget, setDropTarget] = useState<Id | null>(null)
  const preview = usePreview(live, spread)
  const colors = useColors()
  const ratio = usePixelRatio()
  const findPicture = usePictures(props.address)
  const { onSize, onView, onCrop } = props

  useEffect(() => {
    const element = wrapper.current
    if (!element) return undefined
    const watcher = new ResizeObserver(() =>
      flushSync(() => onSize({ width: element.clientWidth, height: element.clientHeight })),
    )
    watcher.observe(element)
    return () => watcher.disconnect()
  }, [onSize])

  const scene: Scene = { book, spread, scale: view.scale, snapTo: snapSettings(settings) }
  const cropFrame = cropping
    ? objectsOn(scene, [cropping.id]).find((object) => object.kind === 'photo')
    : undefined

  const draft = useMemo(() => {
    const cropped: Command[] = cropping
      ? changeOnSpread(book, spread, { [cropping.id]: { crop: cropping.crop } })
      : []
    const commands = [...cropped, ...typing.draft, ...(preview?.commands ?? [])]
    return commands.length ? applyCommands(book, commands) : book
  }, [book, spread, cropping, preview, typing.draft])
  const shown = drawable === book ? draft : drawable
  const spreadIndex = spreadIndexOf(book, (spread.right ?? spread.left)?.id ?? '')
  const shownSpread = shown && spreadAt(shown, spreadIndex)
  const draftSpread = spreadAt(draft, spreadIndex) ?? spread
  const drawn = { book: draft, spread: draftSpread }

  useEffect(() => {
    if (drawable !== book) return undefined
    const wait = setTimeout(() => {
      for (const next of [spreadAt(book, spreadIndex + 1), spreadAt(book, spreadIndex - 1)]) {
        for (const page of next ? spreadPages(next) : []) {
          for (const item of describePage(book, page, fonts, sheetOf(book, page)).items) {
            const photo = item.kind === 'photo' && book.photos[item.photoId]
            if (photo) findPicture(photo, item, view.scale * ratio, false)
          }
        }
      }
    }, restBeforeReading)
    return () => clearTimeout(wait)
  }, [book, drawable, spreadIndex, view.scale, ratio, findPicture])

  useEffect(() => {
    const element = wrapper.current
    const turnWheel = (event: WheelEvent) => {
      event.preventDefault()
      const box = element?.getBoundingClientRect()
      const at = { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) }
      const grown = Math.exp(-event.deltaY / 500)
      const photo = cropFrame?.photoId ? book.photos[cropFrame.photoId] : undefined
      if (event.ctrlKey) onView(zoomAt(view, at, view.scale * grown))
      else if (cropping && cropFrame && photo) {
        const crop = zoomCrop(photo, cropFrame, cropping.crop, cropping.crop.zoom * grown)
        onCrop({ id: cropping.id, crop })
      } else {
        const [across, down] = event.shiftKey ? [event.deltaY, 0] : [event.deltaX, event.deltaY]
        onView({ ...view, x: view.x - across, y: view.y - down })
      }
    }
    element?.addEventListener('wheel', turnWheel, { passive: false })
    return () => element?.removeEventListener('wheel', turnWheel)
  }, [view, onView, cropping, cropFrame, book.photos, onCrop])

  useEffect(() => {
    const holdSpace = (event: KeyboardEvent) => {
      if (event.code === 'Space') setSpaceHeld(event.type === 'keydown')
    }
    window.addEventListener('keydown', holdSpace)
    window.addEventListener('keyup', holdSpace)
    return () => {
      window.removeEventListener('keydown', holdSpace)
      window.removeEventListener('keyup', holdSpace)
    }
  }, [])

  const screenPoint = ({ clientX, clientY }: { clientX: number; clientY: number }): Point => {
    const box = wrapper.current?.getBoundingClientRect()
    return { x: clientX - (box?.left ?? 0), y: clientY - (box?.top ?? 0) }
  }
  const isRepeat = (event: { timeStamp: number }, point: Point) =>
    event.timeStamp - firstPress.current.time < repeatWithin &&
    near(point, firstPress.current.point, reach)
  const aimedAt = (event: MouseEvent): Point => {
    const point = screenPoint(event)
    return isRepeat(event, point) ? toScreen(view, firstPress.current.at) : point
  }

  const chosen = objectsOn(scene, selection)
  const free = movable(scene, selection)
  const only = chosen.length === 1 ? (chosen[0] ?? null) : null
  const frame = free.length ? (only ?? { ...boxOf(free), angle: 0 }) : null
  const hasGrip =
    only?.kind === 'photo' &&
    only.photoId !== null &&
    Math.min(only.width, only.height) * view.scale > 72

  function handleAt(point: Point): Handle | 'turn' | 'grip' | null {
    if (!frame || cropping || typing.isOn) return null
    if (near(point, toScreen(view, turnHandle(frame, view.scale)), reach)) return 'turn'
    if (hasGrip && near(point, toScreen(view, center(frame)), reach)) return 'grip'
    const isSmall = Math.min(frame.width, frame.height) * view.scale < 48
    const isInside = holds(frame, toSpread(view, point))
    const within = isSmall && isInside ? 4 : reach
    const found = handles
      .filter(({ y }) => only?.kind !== 'line' || y === 0)
      .map((handle) => {
        const { x, y } = toScreen(view, handlePoint(frame, handle))
        return { handle, distance: Math.hypot(point.x - x, point.y - y) }
      })
      .toSorted((a, b) => a.distance - b.distance)[0]
    return found && found.distance <= within ? found.handle : null
  }

  function objectsAt(point: Point): PageObject[] {
    const at = toSpread(view, point)
    return objectsOn(scene)
      .filter((object) => {
        const slack = object.kind === 'line' ? lineReach / view.scale : 0
        return !object.hidden && holds(object, at, slack)
      })
      .toReversed()
  }

  function guideAt(point: Point): PlacedGuide | null {
    if (!precise || !props.guidesShown || props.trimmed || book.guides?.locked) return null
    return (
      guidesOn(book, spread).find(
        ({ axis, at }) => Math.abs(toScreen(view, { x: at, y: at })[axis] - point[axis]) <= 4,
      ) ?? null
    )
  }

  const rulerAt = ({ x, y }: Point): Axis | null => {
    if (!precise || props.trimmed || book.guides?.locked) return null
    if (y < rulerSize && x > rulerSize) return 'y'
    return x < rulerSize && y > rulerSize ? 'x' : null
  }

  function cropGesture(id: Id, crop: Crop, object: PhotoFrame, start: Point, isTurn: boolean) {
    const photo = object.photoId ? book.photos[object.photoId] : undefined
    return (at: Point): Preview => {
      if (photo) {
        const by = turnPoint({ x: at.x - start.x, y: at.y - start.y }, -object.angle)
        const next = isTurn
          ? straightenCrop(
              photo,
              object,
              crop,
              crop.angle + angleBetween(center(object), start, at),
            )
          : panCrop(photo, object, crop, by)
        onCrop({ id, crop: next })
      }
      return { commands: [] }
    }
  }

  function begin(point: Point, keys: Keys): Partial<Active> {
    const at = toSpread(view, point)
    if (cropping && cropFrame) {
      const isTurn = near(point, toScreen(view, turnHandle(cropFrame, view.scale)), reach)
      if (isTurn || holds(cropFrame, at)) {
        return { gesture: cropGesture(cropping.id, cropping.crop, cropFrame, at, isTurn) }
      }
      return { release: props.onAcceptCrop }
    }
    if (typing.isOn && typing.holds(at)) {
      typing.press(at, keys.shift)
      return { isInText: true }
    }
    if (typing.isOn && typing.isFresh && typing.box && !objectsAt(point).length) {
      const gesture = drawnBox(scene, typing.box, at)
      return { name: words.steps.draw, gesture, release: () => props.onSelect([], null) }
    }
    typing.end()
    const ruler = rulerAt(point)
    if (ruler) return { name: 'guide', gesture: guideGesture(scene, ruler), isMoving: true }
    const handle = handleAt(point)
    if (handle === 'turn') return { name: 'turn', gesture: turnGesture(scene, selection, at) }
    if (handle === 'grip' && only && !keys.shift) {
      return { name: 'swap', gesture: swapGesture(scene, only.id) }
    }
    if (handle && typeof handle === 'object') {
      return { name: 'resize', gesture: resizeGesture(scene, selection, handle, at) }
    }
    const hits = objectsAt(point)
    const all = objectsOn(scene)
    const [top] = hits
    const guide = guideAt(point)
    if (guide && !top) return { name: 'guide', gesture: guideGesture(scene, guide.axis, guide) }
    if (!top) {
      if (!keys.shift) props.onSelect([], null)
      const gesture = marqueeGesture(scene, selection, null, at)
      return { gesture }
    }
    const entered = inside && hits.some(({ groupId }) => groupId === inside) ? inside : null
    const current = hits.find(({ id }) => selection.includes(id))
    const target = current ?? hits.find(({ groupId }) => !entered || groupId === entered) ?? top
    const units = byGroup(all, [target.id], entered)
    if (current) {
      const beneath = hits[hits.indexOf(current) + 1] ?? top
      return {
        name: keys.alt ? 'copy' : 'move',
        gesture: free.length ? moveGesture(scene, selection, at) : null,
        release: () => {
          if (keys.alt) props.onSelect(byGroup(all, [beneath.id], entered), entered)
          else if (keys.shift) {
            props.onSelect(
              selection.filter((id) => !units.includes(id)),
              entered,
            )
          } else props.onSelect(byGroup(all, [top.id], entered), entered)
        },
      }
    }
    const beneath = keys.alt && hits[1] ? byGroup(all, [hits[1].id], entered) : units
    const next = keys.shift ? [...selection, ...units] : keys.alt ? beneath : units
    props.onSelect(next, entered)
    if (keys.alt && hits[1]) return {}
    return movable(scene, next).length
      ? { name: 'move', gesture: moveGesture(scene, next, at) }
      : {}
  }

  function press(event: PointerEvent<HTMLDivElement>) {
    if (event.button > 1 || active.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    const from = screenPoint(event)
    const { at, view: seenIn } = firstPress.current
    if (isRepeat(event, from)) {
      firstPress.current.time = event.timeStamp
      if (seenIn !== view && !near(toScreen(view, at), from, startAfter)) return
    } else {
      firstPress.current = { time: event.timeStamp, point: from, at: toSpread(view, from), view }
    }
    const isPan = event.button === 1 || (isSpaceHeld && !typing.isOn)
    active.current = {
      madeOn: spreadPages(spread),
      name: null,
      from,
      gesture: null,
      pan: isPan ? view : null,
      isMoving: false,
      release: null,
      ...(isPan ? {} : begin(from, keysOf(event))),
    }
  }

  function hover(point: Point): string {
    if (isSpaceHeld && !typing.isOn) return 'grab'
    if (typing.isOn && typing.holds(toSpread(view, point))) return 'text'
    if (cropping) return 'move'
    if (rulerAt(point)) return rulerAt(point) === 'x' ? 'ew' : 'ns'
    const handle = handleAt(point)
    if (handle === 'turn' || handle === 'grip') return 'grab'
    if (handle) return cursorOf(handle, frame?.angle ?? 0)
    if (objectsAt(point).length) return 'move'
    const guide = guideAt(point)
    if (guide) return guide.axis === 'x' ? 'ew' : 'ns'
    return 'default'
  }

  const hasTurned = (photo: Id) => !objectsOn(scene, [photo]).length
  const pageBelow = (event: PointerEvent) =>
    wrapper.current?.contains(document.elementFromPoint(event.clientX, event.clientY))
      ? pageUnder(spread, toSpread(view, screenPoint(event)).x).id
      : null

  const under = (event: PointerEvent | DragEvent) =>
    frameAt(book, spread, toSpread(view, screenPoint(event)))
  const photoBelow = (event: PointerEvent) => {
    const below = under(event)
    return below?.photoId ? below.id : null
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const point = screenPoint(event)
    const now = active.current
    if (!now) {
      event.currentTarget.dataset.cursor = hover(point)
      return
    }
    if (!now.isMoving && near(point, now.from, startAfter)) return
    if (!now.isMoving && (now.name === 'move' || now.name === 'swap')) {
      now.photo = only?.kind === 'photo' && only.photoId ? only.id : null
    }
    now.isMoving = true
    if (now.photo) {
      const aimed = pageAt(event)
      props.onAim(aimed)
      if (aimed || hasTurned(now.photo)) {
        const carried = toSpread(view, point)
        const target = aimed ? null : photoBelow(event)
        live.set({ commands: [], target, carried, madeOn: spreadPages(spread) })
        return
      }
    }
    if (now.pan) {
      onView({
        ...now.pan,
        x: now.pan.x + point.x - now.from.x,
        y: now.pan.y + point.y - now.from.y,
      })
    } else if (now.isInText) typing.press(toSpread(view, point), true)
    else if (now.gesture) {
      live.set({ ...now.gesture(toSpread(view, point), keysOf(event)), madeOn: now.madeOn })
    }
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const now = active.current
    const result = previewOn(live, spread)
    active.current = null
    live.set(null)
    props.onAim(null)
    if (!now || event.type === 'pointercancel') return
    if (!now.isMoving) {
      now.release?.()
      return
    }
    if (now.photo) {
      const isElsewhere = hasTurned(now.photo)
      const aimed = pageAt(event)
      const pageId = aimed ?? (isElsewhere ? pageBelow(event) : null)
      if (pageId) props.onMove(now.photo, pageId, aimed ? null : photoBelow(event))
      if (pageId || isElsewhere) return
    }
    if (!result) return
    if (result.marquee) props.onSelect(result.selection ?? [], null)
    else if (now.name === 'swap') {
      if (now.photo && result.target) {
        props.onCommit(swapPhotos(book, spread, now.photo, result.target), 'swap', [result.target])
      }
    } else if (now.name === 'guide') {
      const removed = result.commands.length ? applyCommands(book, result.commands) : book
      const { guide } = result
      const added = guide
        ? addGuide(
            removed,
            spreadAt(removed, spreadIndex) ?? spread,
            guide.axis,
            guide.at,
            props.guidesForAll,
          )
        : []
      props.onCommit([...result.commands, ...added], 'guide')
    } else if (now.name) {
      props.onCommit(result.commands, result.selection ? 'copy' : now.name, result.selection)
    }
  }

  function open(event: MouseEvent) {
    if (cropping) return
    const point = aimedAt(event)
    const at = toSpread(view, point)
    if (typing.isOn && typing.holds(at)) {
      typing.chooseAt(at, 'word')
      return
    }
    const hits = objectsAt(point)
    const top = hits.find(({ id }) => selection.includes(id)) ?? hits[0]
    if (!top) return
    if (top.groupId && top.groupId !== inside) props.onSelect([top.id], top.groupId)
    else if (top.kind === 'photo' && top.photoId && !top.locked) {
      props.onSelect([top.id], inside)
      onCrop({ id: top.id, crop: top.crop })
    } else if (top.kind === 'text' && !top.locked) {
      props.onSelect([top.id], inside)
      typing.begin(top.id, { at })
    }
  }

  const look = { view, ratio, colors }
  const shownIds = preview?.selection ?? selection
  const shownObjects = objectsOn(drawn, shownIds)
  const shownFree = shownObjects.filter(({ locked, hidden }) => !locked && !hidden)
  const shownOnly = shownObjects.length === 1 ? (shownObjects[0] ?? null) : null
  const handleBox = shownFree.length ? (shownOnly ?? { ...boxOf(shownFree), angle: 0 }) : null
  const target = objectsOn(drawn, [preview?.target ?? dropTarget ?? '']).at(0)
  const croppedFrame =
    cropping && objectsOn(drawn, [cropping.id]).find(({ kind }) => kind === 'photo')
  const bands = objectsOn(drawn).flatMap((object) => {
    const band =
      object.kind === 'photo' && object.photoId && !object.hidden
        ? foldBand(draft, draftSpread, object)
        : null
    return band ? [{ id: object.id, band }] : []
  })

  return (
    <div
      ref={wrapper}
      className="editor-canvas"
      role="application"
      aria-label={text.canvas}
      tabIndex={0}
      onPointerDown={press}
      onPointerMove={drag}
      onPointerUp={finish}
      onPointerCancel={finish}
      onDoubleClick={open}
      onMouseDown={(event) => {
        if (!typing.isOn) return
        event.preventDefault()
        focusText()
        if (event.detail === 3) typing.chooseAt(toSpread(view, aimedAt(event)), 'paragraph')
      }}
      onDragOver={(event) => {
        const isUse = hasUse(event)
        if (!isUse && !hasPhotos(event) && !hasFiles(event)) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setDropTarget(isUse ? null : (under(event)?.id ?? null))
      }}
      onDragLeave={() => setDropTarget(null)}
      onDrop={(event) => {
        const at = toSpread(view, screenPoint(event))
        setDropTarget(null)
        if (hasUse(event)) props.onUse(at)
        else if (hasPhotos(event)) props.onDrop(draggedPhotos(event), at)
        else if (hasFiles(event)) props.onDropFiles(event.dataTransfer.files, at)
        else return
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      {size.width > 0 && (
        <Stage key={ratio} width={size.width} height={size.height} listening={false}>
          <Layer listening={false}>
            {shown && shownSpread && (
              <PageShape
                committed={drawable ?? book}
                book={shown}
                spread={shownSpread}
                fonts={fonts}
                view={view}
                ratio={ratio}
                findPicture={findPicture}
                trimmed={props.trimmed}
                cropping={cropping?.id ?? null}
                typing={typing.isOn ? (typing.box?.id ?? null) : null}
              />
            )}
          </Layer>
          <Layer listening={false}>
            {!props.trimmed &&
              bands.map(({ id, band }) => {
                const { x, y } = toScreen(view, band)
                return (
                  <Rect
                    key={id}
                    name="binding"
                    x={x}
                    y={y}
                    width={band.width * view.scale}
                    height={band.height * view.scale}
                    fill={colors.binding}
                  />
                )
              })}
            {props.guidesShown && !props.trimmed && (
              <Guides book={draft} spread={draftSpread} look={look} size={size} precise={precise} />
            )}
            {!props.trimmed && (
              <LinkLines {...drawn} selection={shownIds} look={look} ofAll={props.guidesShown} />
            )}
            {!props.trimmed &&
              emptyBoxes(drawn).map((box) => <Outline key={box.id} box={box} look={look} dashed />)}
            {!cropping &&
              shownObjects.map((object) => (
                <Outline key={object.id} box={object} look={look} dashed={object.locked} />
              ))}
            {!cropping && shownFree.length > 1 && handleBox && (
              <Outline box={handleBox} look={look} />
            )}
            {!cropping && !typing.isOn && handleBox && !preview && (
              <Handles box={handleBox} look={look} only={shownOnly} grip={hasGrip} />
            )}
            {croppedFrame && <CropHandles box={croppedFrame} look={look} />}
            {target && <Outline box={target} look={look} width={3} />}
            {preview?.carried && (
              <Rect
                {...toScreen(view, preview.carried)}
                offsetX={24}
                offsetY={18}
                width={48}
                height={36}
                fill={colors.surface}
                stroke={colors.accent}
                strokeWidth={2}
                opacity={0.85}
              />
            )}
            {preview?.marquee && (
              <Rect
                {...toScreen(view, preview.marquee)}
                width={preview.marquee.width * view.scale}
                height={preview.marquee.height * view.scale}
                stroke={colors.accent}
                strokeWidth={1}
                dash={[4, 3]}
              />
            )}
            {preview?.guide && <GuideLine guide={preview.guide} look={look} size={size} />}
            {preview?.marks && <Marks marks={preview.marks} look={look} units={settings.units} />}
            {precise && !props.trimmed && (
              <Rulers
                book={draft}
                spread={draftSpread}
                look={look}
                size={size}
                units={settings.units}
              />
            )}
          </Layer>
        </Stage>
      )}
      {typing.isOn && (
        <TypingLayer
          key={typing.box?.id}
          book={book}
          typing={typing}
          view={view}
          keys={props.textKeys}
        />
      )}
      {props.children}
    </div>
  )
}
