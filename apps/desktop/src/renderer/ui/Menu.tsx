import type { LucideIcon } from 'lucide-react'
import { type KeyboardEvent, type RefObject, type ToggleEvent, useId } from 'react'
import { IconButton } from './IconButton.tsx'
import './Menu.css'

type MenuItem = { name: string; disabled?: boolean; onChoose: () => void }
type Props = {
  icon: LucideIcon
  label: string
  items: MenuItem[]
  button?: RefObject<HTMLButtonElement | null>
}

const steps: Record<string, number> = { ArrowUp: -1, ArrowDown: 1 }

function move(event: KeyboardEvent<HTMLElement>) {
  const step = steps[event.key]
  if (!step) return
  event.preventDefault()
  const items = [...event.currentTarget.querySelectorAll<HTMLElement>('button:enabled')]
  const at = items.findIndex((item) => item === document.activeElement)
  items.at(at < 0 && step < 0 ? -1 : (at + step) % items.length)?.focus()
}

const focusFirst = ({ newState, currentTarget }: ToggleEvent<HTMLElement>) => {
  if (newState === 'open') currentTarget.querySelector<HTMLElement>('button:enabled')?.focus()
}

export function Menu({ icon, label, items, button }: Props) {
  const id = useId()
  return (
    <>
      <IconButton icon={icon} label={label} popoverTarget={id} aria-haspopup="menu" ref={button} />
      <div
        id={id}
        popover="auto"
        role="menu"
        tabIndex={-1}
        className="menu"
        onKeyDown={move}
        onToggle={focusFirst}
      >
        {items.map(({ name, disabled, onChoose }, index) => (
          <button
            key={index}
            type="button"
            role="menuitem"
            disabled={disabled}
            popoverTarget={id}
            popoverTargetAction="hide"
            onClick={onChoose}
          >
            {name}
          </button>
        ))}
      </div>
    </>
  )
}
