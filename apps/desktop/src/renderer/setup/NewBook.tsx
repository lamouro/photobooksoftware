import { type FormEvent, useState } from 'react'
import { type BookSpec, type SizeId, toPoints } from '@photobook/core'
import type { NewBook as Choices } from '../../shared/books.ts'
import { text } from '../text.ts'
import { Button } from '../ui/Button.tsx'
import { Field } from '../ui/Field.tsx'
import { Select } from '../ui/Select.tsx'
import './NewBook.css'

type Props = { onBack: () => void; onCreate: (choices: Choices) => Promise<void> }

const trims = { '7x7': [6.75, 6.63], '8x10': [8, 10], '10x8': [9.5, 8] } as const
type OfferedSize = Extract<SizeId, keyof typeof trims>

function specFor(size: OfferedSize): BookSpec {
  const [width, height] = trims[size]
  const bleed = toPoints(0.125, 'in')
  return {
    size,
    trim: { width: toPoints(width, 'in'), height: toPoints(height, 'in') },
    cover: 'softcover',
    paper: 'standard',
    profile: {
      id: 'generic',
      name: 'Generic print shop',
      exportedPage: null,
      bleed: { top: bleed, bottom: bleed, outside: bleed, inside: bleed },
      safeMargin: toPoints(0.25, 'in'),
      hardcoverSafeMargin: toPoints(1, 'in'),
      exportedCover: null,
      spineWidth: null,
      flapWidth: null,
      hingeWidth: null,
      coverWrap: null,
      enteredFor: null,
      color: 'cmyk',
      pageFileLimit: 2_000_000_000,
      coverFileLimit: 90_000_000,
      spreads: false,
      cropMarks: false,
    },
  }
}

export function NewBook({ onBack, onCreate }: Props) {
  const [title, setTitle] = useState('')
  const [size, setSize] = useState<OfferedSize>('8x10')
  const [busy, setBusy] = useState(false)

  async function create(event: FormEvent): Promise<void> {
    event.preventDefault()
    setBusy(true)
    await onCreate({ spec: specFor(size), title, author: '' }).finally(() => setBusy(false))
  }

  return (
    <main className="new-book">
      <h1>{text.newBook}</h1>
      <form onSubmit={(event) => void create(event)}>
        <Field
          label={text.bookTitle}
          value={title}
          placeholder={text.untitled}
          maxLength={200}
          onChange={(event) => setTitle(event.target.value)}
        />
        <Select
          label={text.size}
          value={size}
          options={(Object.keys(trims) as OfferedSize[]).map((id) => [id, text.sizes[id]])}
          onChange={setSize}
        />
        <div className="new-book-actions">
          <Button onClick={onBack}>{text.back}</Button>
          <Button kind="primary" type="submit" disabled={busy}>
            {text.createBook}
          </Button>
        </div>
      </form>
    </main>
  )
}
