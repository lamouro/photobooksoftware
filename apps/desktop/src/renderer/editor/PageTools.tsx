import type { EditorState, NewKind } from '@photobook/core'
import { Eye, Image, Redo2, Settings2, Shapes, Type, Undo2 } from 'lucide-react'
import { IconButton } from '../ui/IconButton.tsx'
import { Menu } from '../ui/Menu.tsx'
import type { Desk } from './design/desk.ts'
import './PageTools.css'
import { PhotoCountPlace } from './PhotoCountPlace.tsx'
import { text } from './text.ts'

type Props = {
  desk: Desk
  history: EditorState['history']
  areSettingsOpen: boolean
  guidesShown: boolean
  trimmed: boolean
  precise: boolean
  onUndo: () => void
  onRedo: () => void
  onAdd: (kind: NewKind) => void
  onSettings: () => void
  onGuides: () => void
  onTrimmed: () => void
  onPrecise: () => void
  onFit: (what: 'spread' | 'page') => void
}

const shapes = ['rectangle', 'oval', 'line'] as const

export function PageTools({ desk, history, ...props }: Props) {
  const { readOnly } = desk
  return (
    <section className="page-tools" aria-label={text.pageTools}>
      <IconButton
        icon={Undo2}
        label={text.undo}
        words={text.undoWord}
        disabled={!history.position}
        onClick={props.onUndo}
      />
      <IconButton
        icon={Redo2}
        label={text.redo}
        words={text.redoWord}
        disabled={history.position === history.steps.length}
        onClick={props.onRedo}
      />
      <hr />
      <IconButton
        icon={Image}
        label={text.addPhoto}
        words={text.photoFrame}
        disabled={readOnly}
        onClick={() => props.onAdd('photo')}
      />
      <IconButton
        icon={Type}
        label={text.addText}
        words={text.kinds.text}
        disabled={readOnly}
        onClick={() => props.onAdd('text')}
      />
      <Menu
        icon={Shapes}
        label={text.addShape}
        words={text.kinds.shape}
        disabled={readOnly}
        items={shapes.map((kind) => ({
          name: text.shapeItems[kind],
          onChoose: () => props.onAdd(kind),
        }))}
      />
      <hr />
      <PhotoCountPlace desk={desk} />
      <span className="space" />
      <IconButton
        icon={Settings2}
        label={text.pageSettings}
        words={text.pageSettings}
        aria-pressed={props.areSettingsOpen}
        onClick={props.onSettings}
      />
      <Menu
        icon={Eye}
        label={text.view}
        words={text.view}
        items={[
          { name: text.fitSpread, onChoose: () => props.onFit('spread') },
          { name: text.fitPage, onChoose: () => props.onFit('page') },
          {
            name: text.guides,
            startsGroup: true,
            checked: props.guidesShown,
            onChoose: props.onGuides,
          },
          { name: text.trimmed, checked: props.trimmed, onChoose: props.onTrimmed },
          { name: text.precise, checked: props.precise, onChoose: props.onPrecise },
        ]}
      />
    </section>
  )
}
