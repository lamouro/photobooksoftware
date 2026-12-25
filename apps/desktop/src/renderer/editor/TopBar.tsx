import type { EditorState, NewKind } from '@photobook/core'
import {
  CircleAlert,
  CircleCheck,
  History as HistoryIcon,
  House,
  LoaderCircle,
  PanelLeft,
  Plus,
  Redo2,
  Undo2,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { text } from './text.ts'
import { IconButton } from '../ui/IconButton.tsx'
import { Menu } from '../ui/Menu.tsx'
import { Switch } from '../ui/Switch.tsx'

type Props = {
  title: string
  status: EditorState['status']
  history: EditorState['history']
  precise: boolean
  actions: ReactNode
  onHome: (() => void) | undefined
  onPanel: () => void
  onUndo: () => void
  onRedo: () => void
  onJump: (to: number) => void
  onAdd: (kind: NewKind) => void
  onPrecise: (precise: boolean) => void
}

const saveIcons = { saved: CircleCheck, saving: LoaderCircle, failed: CircleAlert }
const saveWords = { saved: text.saved, saving: text.saving, failed: text.notSaved }
const kinds: NewKind[] = ['photo', 'text', 'rectangle', 'oval', 'line']

export function TopBar(props: Props) {
  const { title, status, history } = props
  const SaveIcon = saveIcons[status]
  const steps = [
    { name: `${history.position ? '' : '• '}${text.start}`, onChoose: () => props.onJump(0) },
    ...history.steps.map(({ name }, index) => ({
      name: `${history.position === index + 1 ? '• ' : ''}${index + 1}. ${name}`,
      onChoose: () => props.onJump(index + 1),
    })),
  ].toReversed()
  return (
    <header className="top-bar">
      {props.onHome && <IconButton icon={House} label={text.home} onClick={props.onHome} />}
      <IconButton icon={PanelLeft} label={text.hidePanel} onClick={props.onPanel} />
      <h1>{title}</h1>
      <output className="save-status">
        <SaveIcon aria-hidden className="icon" />
        {saveWords[status]}
      </output>
      <IconButton
        icon={Undo2}
        label={text.undo}
        disabled={!history.position}
        onClick={props.onUndo}
      />
      <IconButton
        icon={Redo2}
        label={text.redo}
        disabled={history.position === history.steps.length}
        onClick={props.onRedo}
      />
      <Menu icon={HistoryIcon} label={text.history} items={steps} />
      <Menu
        icon={Plus}
        label={text.add}
        items={kinds.map((kind) => ({
          name: text.addItems[kind],
          onChoose: () => props.onAdd(kind),
        }))}
      />
      <span className="space" />
      <Switch label={text.precise} checked={props.precise} onChange={props.onPrecise} />
      {props.actions}
    </header>
  )
}
