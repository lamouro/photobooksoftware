import { ChevronDown, ChevronUp, Rows3 } from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { IconButton } from '../ui/IconButton.tsx'
import { Panel } from '../ui/Panel.tsx'
import { Tabs } from '../ui/Tabs.tsx'
import './Shelf.css'
import { text } from './text.ts'

export type ShelfTab = { name: string; content: ReactNode }
type Props = { tabs: [ShelfTab, ...ShelfTab[]]; isOpen: boolean; onOpen: (isOpen: boolean) => void }

function turnSideways(event: WheelEvent) {
  const row = (event.target as Element).closest('.shelf-scroll, .photo-grid')
  if (!row || event.ctrlKey || event.shiftKey || row.scrollWidth <= row.clientWidth) return
  if (row.scrollHeight > row.clientHeight) return
  event.preventDefault()
  row.scrollLeft += event.deltaX + event.deltaY
}

export function Shelf({ tabs, isOpen, onOpen }: Props) {
  const id = useId()
  const [chosen, setChosen] = useState(tabs[0].name)
  const [isTall, setTall] = useState(false)
  const current = tabs.find(({ name }) => name === chosen) ?? tabs[0]
  const shelf = useRef<HTMLElement>(null)
  useEffect(() => {
    const element = shelf.current
    element?.addEventListener('wheel', turnSideways, { passive: false })
    return () => element?.removeEventListener('wheel', turnSideways)
  }, [])
  return (
    <aside ref={shelf} className="shelf" aria-label={text.shelf}>
      <div className="shelf-tabs">
        <Tabs
          id={id}
          label={text.shelf}
          names={tabs.map(({ name }) => name)}
          chosen={isOpen ? current.name : null}
          onChoose={(name) => {
            setChosen(name)
            onOpen(true)
          }}
        />
        <span className="space" />
        {isOpen && (
          <IconButton
            icon={Rows3}
            label={text.moreRows}
            aria-pressed={isTall}
            onClick={() => setTall(!isTall)}
          />
        )}
        <IconButton
          icon={isOpen ? ChevronUp : ChevronDown}
          label={text.hideShelf}
          aria-expanded={isOpen}
          onClick={() => onOpen(!isOpen)}
        />
      </div>
      {isOpen && (
        <Panel isTall={isTall}>
          <div
            key={current.name}
            role="tabpanel"
            aria-labelledby={`${id}-${current.name}`}
            className="tab-panel"
          >
            {current.content}
          </div>
        </Panel>
      )}
    </aside>
  )
}
