import { type KeyboardEvent, type ReactNode, useId, useState } from 'react'
import './Tabs.css'

type Tab = { name: string; content: ReactNode }
const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1 }

export function Tabs({ label, tabs }: { label: string; tabs: [Tab, ...Tab[]] }) {
  const id = useId()
  const [chosen, setChosen] = useState(tabs[0].name)
  const current = tabs.find(({ name }) => name === chosen) ?? tabs[0]

  function move(event: KeyboardEvent) {
    const step = steps[event.key]
    const next = step && tabs[(tabs.indexOf(current) + step + tabs.length) % tabs.length]
    if (!next) return
    setChosen(next.name)
    document.getElementById(`${id}-${next.name}`)?.focus()
  }

  return (
    <div className="tabs">
      <div role="tablist" aria-label={label} className="tab-list">
        {tabs.map(({ name }) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`${id}-${name}`}
            className="tab"
            aria-selected={name === current.name}
            tabIndex={name === current.name ? 0 : -1}
            onClick={() => setChosen(name)}
            onKeyDown={move}
          >
            {name}
          </button>
        ))}
      </div>
      <div role="tabpanel" aria-labelledby={`${id}-${current.name}`} className="tab-panel">
        {current.content}
      </div>
    </div>
  )
}
