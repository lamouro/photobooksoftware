import type { EditorState } from '@photobook/core'
import { CircleAlert, CircleCheck, Ellipsis, House, LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from '../ui/IconButton.tsx'
import { Menu, type MenuItem } from '../ui/Menu.tsx'
import { text } from './text.ts'

type Props = {
  title: string
  status: EditorState['status']
  actions: ReactNode
  onHome: (() => void) | undefined
}

const saveIcons = { saved: CircleCheck, saving: LoaderCircle, failed: CircleAlert }
const saveWords = { saved: text.saved, saving: text.saving, failed: text.notSaved }

export const MoreMenu = ({ items }: { items: MenuItem[] }) => (
  <Menu icon={Ellipsis} label={text.more} words={text.more} items={items} />
)

export function TopBar({ title, status, actions, onHome }: Props) {
  const SaveIcon = saveIcons[status]
  return (
    <header className="top-bar">
      {onHome && <IconButton icon={House} label={text.home} words={text.home} onClick={onHome} />}
      <h1 title={title}>{title}</h1>
      <output className="save-status">
        <SaveIcon aria-hidden className="icon" />
        {saveWords[status]}
      </output>
      <span className="space" />
      {actions}
    </header>
  )
}
