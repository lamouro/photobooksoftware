import type { Book, Id, OrderStep, Page, PageObject } from '@photobook/core'
import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, LockOpen } from 'lucide-react'
import { nameOf } from './names.ts'
import { Section } from './Section.tsx'
import { text } from './text.ts'
import { IconButton } from '../ui/IconButton.tsx'

type Props = {
  book: Book
  pages: Page[]
  selection: Id[]
  onSelect: (id: Id) => void
  onReorder: (page: Page, id: Id, step: OrderStep) => void
  onChange: (
    id: Id,
    values: Partial<Pick<PageObject, 'name' | 'hidden' | 'locked'>>,
    name: 'rename' | 'hide' | 'show' | 'lock' | 'unlock',
  ) => void
}

export function LayersPanel({ book, pages, selection, onSelect, onReorder, onChange }: Props) {
  return (
    <Section title={text.layers}>
      {pages.every(({ objects }) => !objects.length) && <p className="hint">{text.noLayers}</p>}
      {pages.map((page) => (
        <ul key={page.id} className="layers" aria-label={text.pages([page.order + 1])}>
          {page.objects.toReversed().map((object) => {
            const { id, hidden, locked, name } = object
            const shownName = name ?? nameOf(book, object)
            return (
              <li key={id} aria-current={selection.includes(id)}>
                <input
                  key={shownName}
                  aria-label={`${text.layerName}: ${shownName}`}
                  defaultValue={shownName}
                  onFocus={() => onSelect(id)}
                  onBlur={({ target }) => {
                    const next = target.value.trim() || null
                    if (next !== name && target.value !== shownName) {
                      onChange(id, { name: next }, 'rename')
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') event.currentTarget.blur()
                  }}
                />
                <IconButton
                  icon={ArrowUp}
                  label={`${text.order.forward}: ${shownName}`}
                  onClick={() => onReorder(page, id, 'forward')}
                />
                <IconButton
                  icon={ArrowDown}
                  label={`${text.order.backward}: ${shownName}`}
                  onClick={() => onReorder(page, id, 'backward')}
                />
                <IconButton
                  icon={hidden ? EyeOff : Eye}
                  label={`${hidden ? text.show : text.hide}: ${shownName}`}
                  onClick={() => onChange(id, { hidden: !hidden }, hidden ? 'show' : 'hide')}
                />
                <IconButton
                  icon={locked ? Lock : LockOpen}
                  label={`${locked ? text.unlock : text.lock}: ${shownName}`}
                  onClick={() => onChange(id, { locked: !locked }, locked ? 'unlock' : 'lock')}
                />
              </li>
            )
          })}
        </ul>
      ))}
    </Section>
  )
}
