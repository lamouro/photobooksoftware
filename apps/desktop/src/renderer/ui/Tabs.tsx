import type { KeyboardEvent } from 'react'
import './Tabs.css'

const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 }

type Props = {
  id: string
  label: string
  names: string[]
  chosen: string | null
  onChoose: (name: string) => void
}

export function Tabs({ id, label, names, chosen, onChoose }: Props) {
  function move(event: KeyboardEvent, name: string) {
    const step = steps[event.key]
    const next = step && names[(names.indexOf(name) + step + names.length) % names.length]
    if (!next) return
    onChoose(next)
    document.getElementById(`${id}-${next}`)?.focus()
  }

  return (
    <div role="tablist" aria-label={label} className="tab-list">
      {names.map((name, index) => (
        <button
          key={name}
          type="button"
          role="tab"
          id={`${id}-${name}`}
          className="tab"
          aria-selected={name === chosen}
          tabIndex={name === chosen || (chosen === null && index === 0) ? 0 : -1}
          onClick={() => onChoose(name)}
          onKeyDown={(event) => move(event, name)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
