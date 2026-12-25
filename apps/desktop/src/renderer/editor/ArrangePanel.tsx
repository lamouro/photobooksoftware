import {
  type Axis,
  boxOf,
  type Edge,
  moveObjects,
  needsEvenStretch,
  type ObjectChanges,
  type OrderStep,
  type PageObject,
  pageLeft,
  type Page,
  smallest,
  stretch,
  tidyAngle,
  type Book,
  type Box,
} from '@photobook/core'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Clipboard,
  Copy,
  Eye,
  EyeOff,
  Group,
  Link,
  Lock,
  LockOpen,
  type LucideIcon,
  Paintbrush,
  PaintBucket,
  RectangleHorizontal,
  RectangleVertical,
  Repeat,
  Scissors,
  Square,
  Trash2,
  Ungroup,
  Unlink,
  CopyPlus,
} from 'lucide-react'
import { useState } from 'react'
import { MeasureField } from './MeasureField.tsx'
import { Section } from './Section.tsx'
import type { EditorSettings } from './settings.ts'
import { text } from './text.ts'
import { IconButton } from '../ui/IconButton.tsx'
import { Select } from '../ui/Select.tsx'

export type AlignTo = keyof typeof text.alignTargets
export type Actions = {
  align: (edge: Edge, to: AlignTo) => void
  distribute: (axis: Axis, gap?: number) => void
  matchSize: (what: 'width' | 'height' | 'size') => void
  place: (changes: ObjectChanges, name: 'move' | 'resize' | 'turn') => void
  group: () => void
  ungroup: () => void
  reorder: (step: OrderStep) => void
  toggleLock: () => void
  toggleHidden: () => void
  copy: () => void
  cut: () => void
  paste: () => void
  duplicate: () => void
  remove: () => void
  copyStyle: () => void
  pasteStyle: () => void
  linkCaption: () => void
  unlinkCaption: () => void
  swap: () => void
}

type Props = {
  book: Book
  page: Page | null
  objects: PageObject[]
  settings: EditorSettings
  precise: boolean
  isStyleReady: boolean
  actions: Actions
}

const edges: [Edge, LucideIcon][] = [
  ['left', AlignStartVertical],
  ['center', AlignCenterVertical],
  ['right', AlignEndVertical],
  ['top', AlignStartHorizontal],
  ['middle', AlignCenterHorizontal],
  ['bottom', AlignEndHorizontal],
]
const spreads: [Axis, LucideIcon][] = [
  ['x', AlignHorizontalDistributeCenter],
  ['y', AlignVerticalDistributeCenter],
]
const sizes: ['width' | 'height' | 'size', LucideIcon][] = [
  ['width', RectangleHorizontal],
  ['height', RectangleVertical],
  ['size', Square],
]
const orders: [OrderStep, LucideIcon][] = [
  ['front', ArrowUpToLine],
  ['forward', ArrowUp],
  ['backward', ArrowDown],
  ['back', ArrowDownToLine],
]

export function ArrangePanel({
  book,
  page,
  objects,
  settings,
  precise,
  isStyleReady,
  actions,
}: Props) {
  const [alignTo, setAlignTo] = useState<AlignTo>('page')
  const [gap, setGap] = useState<number | null>(null)
  const isLocked = objects.every(({ locked }) => locked)
  const isHidden = objects.every(({ hidden }) => hidden)
  const frames = objects.filter(({ kind }) => kind === 'photo')
  const linked = objects.some((object) => object.kind === 'photo' && object.captionId)
  const isPair =
    objects.length === 2 && frames.length === 1 && objects.some(({ kind }) => kind === 'text')
  const units = new Set(objects.map(({ id, groupId }) => groupId ?? id)).size
  const [only] = objects.length === 1 ? objects : []
  const canCopyStyle = only?.kind === 'photo' || only?.kind === 'text'
  return (
    <>
      <Section title={text.arrange}>
        <div className="buttons">
          <IconButton icon={Copy} label={text.copy} onClick={actions.copy} />
          <IconButton icon={Scissors} label={text.cut} onClick={actions.cut} />
          <IconButton icon={Clipboard} label={text.paste} onClick={actions.paste} />
          <IconButton icon={CopyPlus} label={text.duplicate} onClick={actions.duplicate} />
          <IconButton
            icon={Trash2}
            label={text.delete}
            onClick={actions.remove}
            disabled={isLocked}
          />
          <IconButton
            icon={Paintbrush}
            label={text.copyStyle}
            onClick={actions.copyStyle}
            disabled={!canCopyStyle}
          />
          <IconButton
            icon={PaintBucket}
            label={text.pasteStyle}
            onClick={actions.pasteStyle}
            disabled={!isStyleReady}
          />
        </div>
        <Select
          label={text.alignTo}
          value={alignTo}
          options={Object.entries(text.alignTargets) as [AlignTo, string][]}
          onChange={setAlignTo}
        />
        <div className="buttons">
          {edges.map(([edge, icon]) => (
            <IconButton
              key={edge}
              icon={icon}
              label={text.edges[edge]}
              disabled={isLocked || (alignTo === 'selection' && units < 2)}
              onClick={() => actions.align(edge, alignTo)}
            />
          ))}
        </div>
        {units > 1 && (
          <>
            <div className="buttons">
              {spreads.map(([axis, icon]) => (
                <IconButton
                  key={axis}
                  icon={icon}
                  label={text.distribute[axis]}
                  onClick={() => actions.distribute(axis, gap ?? undefined)}
                />
              ))}
              {sizes.map(([what, icon]) => (
                <IconButton
                  key={what}
                  icon={icon}
                  label={text.same[what]}
                  onClick={() => actions.matchSize(what)}
                />
              ))}
            </div>
            <MeasureField
              label={text.gap}
              value={gap}
              unit={settings.units}
              empty={text.even}
              onChange={setGap}
              onClear={() => setGap(null)}
            />
          </>
        )}
        <div className="buttons">
          {orders.map(([step, icon]) => (
            <IconButton
              key={step}
              icon={icon}
              label={text.order[step]}
              onClick={() => actions.reorder(step)}
            />
          ))}
          <IconButton
            icon={Group}
            label={text.group}
            onClick={actions.group}
            disabled={objects.length < 2}
          />
          <IconButton
            icon={Ungroup}
            label={text.ungroup}
            onClick={actions.ungroup}
            disabled={!objects.some(({ groupId }) => groupId)}
          />
        </div>
        <div className="buttons">
          <IconButton
            icon={isLocked ? LockOpen : Lock}
            label={isLocked ? text.unlock : text.lock}
            onClick={actions.toggleLock}
          />
          <IconButton
            icon={isHidden ? Eye : EyeOff}
            label={isHidden ? text.show : text.hide}
            onClick={actions.toggleHidden}
          />
          {isPair && (
            <IconButton icon={Link} label={text.linkCaption} onClick={actions.linkCaption} />
          )}
          {linked && (
            <IconButton icon={Unlink} label={text.unlinkCaption} onClick={actions.unlinkCaption} />
          )}
          {objects.length === 2 && frames.length === 2 && (
            <IconButton icon={Repeat} label={text.swap} onClick={actions.swap} />
          )}
        </div>
      </Section>
      {precise && page && (
        <PlaceFields
          left={pageLeft(book, page)}
          objects={isLocked ? objects : objects.filter(({ locked }) => !locked)}
          isLocked={isLocked}
          units={settings.units}
          onPlace={actions.place}
        />
      )}
    </>
  )
}

type PlaceProps = {
  left: number
  objects: PageObject[]
  isLocked: boolean
  units: EditorSettings['units']
  onPlace: Actions['place']
}

function PlaceFields({ left, objects, isLocked, units, onPlace }: PlaceProps) {
  const [only] = objects.length === 1 ? objects : []
  const box: Box = only ?? boxOf(objects)
  const isEven = !only && needsEvenStretch(objects)
  const move = (axis: Axis) => (at: number) =>
    onPlace(
      moveObjects(objects, {
        x: axis === 'x' ? at + left - box.x : 0,
        y: axis === 'y' ? at - box.y : 0,
      }),
      'move',
    )
  const resize = (side: 'width' | 'height') => (length: number) => {
    const scale = box[side] ? length / box[side] : 1
    const next = isEven
      ? { ...box, width: box.width * scale, height: box.height * scale }
      : { ...box, [side]: length }
    const { x, y, width, height } = next
    onPlace(only ? { [only.id]: { x, y, width, height } } : stretch(objects, box, next), 'resize')
  }
  const field = { unit: units, disabled: isLocked }
  return (
    <Section title={text.position}>
      <div className="pairs">
        <MeasureField {...field} label={text.exact.x} value={box.x - left} onChange={move('x')} />
        <MeasureField {...field} label={text.exact.y} value={box.y} onChange={move('y')} />
        <MeasureField
          {...field}
          label={text.exact.width}
          value={box.width}
          least={smallest}
          onChange={resize('width')}
        />
        <MeasureField
          {...field}
          label={text.exact.height}
          value={box.height}
          least={only?.kind === 'line' ? 0 : smallest}
          onChange={resize('height')}
        />
        {only && (
          <MeasureField
            {...field}
            label={text.exact.angle}
            unit={null}
            value={only.angle}
            onChange={(angle) => onPlace({ [only.id]: { angle: tidyAngle(angle) } }, 'turn')}
          />
        )}
      </div>
    </Section>
  )
}
