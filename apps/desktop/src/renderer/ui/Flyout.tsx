import type { LucideIcon } from 'lucide-react'
import { type ReactNode, useId } from 'react'
import './Flyout.css'
import { IconButton } from './IconButton.tsx'

type Props = {
  icon: LucideIcon
  label: string
  words?: string
  isOn?: boolean
  opensOnDrag?: boolean
  children: ReactNode
}

export function Flyout({ icon, label, words, isOn, opensOnDrag, children }: Props) {
  const id = useId()
  return (
    <>
      <IconButton
        icon={icon}
        label={label}
        words={words}
        popoverTarget={id}
        aria-pressed={isOn}
        onDragEnter={() => {
          if (opensOnDrag) document.getElementById(id)?.showPopover()
        }}
      />
      <div id={id} popover="auto" role="group" aria-label={label} className="flyout">
        {children}
      </div>
    </>
  )
}
