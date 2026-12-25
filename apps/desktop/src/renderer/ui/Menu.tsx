import { Check, ChevronRight, type LucideIcon } from 'lucide-react'
import { type KeyboardEvent, type RefObject, type ToggleEvent, useId } from 'react'
import { IconButton } from './IconButton.tsx'
import './Menu.css'

export type MenuItem = { name: string; disabled?: boolean; startsGroup?: boolean } & (
  { onChoose: () => void; checked?: boolean } | { items: MenuItem[] }
)
type Props = {
  icon: LucideIcon
  label: string
  words?: string
  disabled?: boolean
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

function MenuList({ id, top, items }: { id: string; top: string; items: MenuItem[] }) {
  const hasChecks = items.some((item) => 'checked' in item)
  return (
    <>
      <div
        id={id}
        popover="auto"
        role="menu"
        tabIndex={-1}
        className="menu"
        onKeyDown={move}
        onToggle={focusFirst}
      >
        {items.map((item, index) => {
          const isParent = 'items' in item
          const isCheck = 'checked' in item
          return (
            <button
              key={index}
              type="button"
              role={isCheck ? 'menuitemcheckbox' : 'menuitem'}
              aria-checked={isCheck ? item.checked : undefined}
              aria-haspopup={isParent ? 'menu' : undefined}
              className={item.startsGroup ? 'starts-group' : undefined}
              disabled={item.disabled}
              popoverTarget={isParent ? `${id}-${index}` : top}
              popoverTargetAction={isParent ? 'show' : 'hide'}
              onClick={isParent ? undefined : item.onChoose}
            >
              {hasChecks && (
                <Check aria-hidden className={isCheck && item.checked ? 'icon' : 'icon unmarked'} />
              )}
              {item.name}
              {isParent && <ChevronRight aria-hidden className="icon" />}
            </button>
          )
        })}
      </div>
      {items.map(
        (item, index) =>
          'items' in item && (
            <MenuList key={index} id={`${id}-${index}`} top={top} items={item.items} />
          ),
      )}
    </>
  )
}

export function Menu({ icon, label, words, disabled, items, button }: Props) {
  const id = useId()
  return (
    <>
      <IconButton
        icon={icon}
        label={label}
        words={words}
        disabled={disabled}
        popoverTarget={id}
        aria-haspopup="menu"
        ref={button}
      />
      <MenuList id={id} top={id} items={items} />
    </>
  )
}
