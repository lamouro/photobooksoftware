import type { Book, Id, Point } from '@photobook/core'
import { Pencil, Plus } from 'lucide-react'
import { dragUse } from '../../library/dragging.ts'
import { IconButton } from '../../ui/IconButton.tsx'
import './text.css'
import { words } from './words.ts'

type Props = {
  book: Book
  readOnly: boolean
  onAdd: () => void
  onEdit: (styleId: Id) => void
  onUse: (styleId: Id) => void
  onDrop: (styleId: Id, at: Point) => void
}

export function StyleCards({ book, readOnly, onAdd, onEdit, onUse, onDrop }: Props) {
  return (
    <div className="shelf-row">
      <div className="shelf-lead">
        <IconButton
          icon={Plus}
          label={words.makeStyle}
          words={words.makeStyle}
          disabled={readOnly}
          onClick={onAdd}
        />
      </div>
      <ul className="shelf-scroll style-cards">
        {Object.values(book.styles).map(({ id, name, text: { family, size } }) => (
          <li key={id}>
            <button
              type="button"
              title={words.useStyle}
              disabled={readOnly}
              draggable
              onDragStart={(event) => dragUse(event, (_pageId, at) => onDrop(id, at))}
              onClick={() => onUse(id)}
            >
              <strong>{name}</strong>
              <span className="hint">{words.styleSample(family, size)}</span>
            </button>
            <IconButton
              icon={Pencil}
              label={words.editStyle(name)}
              disabled={readOnly}
              onClick={() => onEdit(id)}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}
