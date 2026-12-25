import { type Command, drawBarcode, hasBarcode, readIsbn, removeBarcode } from '@photobook/core'
import { useId, useState } from 'react'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Section } from '../Section.tsx'
import type { Desk } from './desk.ts'
import { text } from './text.ts'

export function Barcode({ desk: { book, commit } }: { desk: Desk }) {
  const [written, setWritten] = useState('')
  const id = useId()
  const isbn = readIsbn(written)
  const problem = written.trim() && typeof isbn === 'string' ? text.isbnProblems[isbn] : ''
  const isDrawn = hasBarcode(book)
  const change = (commands: Command[]) => commit(commands, text.steps.barcode)
  return (
    <Section title={text.barcode}>
      <Field
        label={text.isbn}
        value={written}
        maxLength={40}
        aria-invalid={problem !== ''}
        aria-describedby={id}
        onChange={({ target }) => setWritten(target.value)}
      />
      <p id={id} role="status" className="hint">
        {problem || text.barcodeHelp}
      </p>
      <Button
        disabled={typeof isbn === 'string'}
        onClick={() => typeof isbn !== 'string' && change(drawBarcode(book, isbn))}
      >
        {isDrawn ? text.replaceBarcode : text.addBarcode}
      </Button>
      {isDrawn && (
        <Button kind="quiet" onClick={() => change(removeBarcode(book))}>
          {text.removeBarcode}
        </Button>
      )}
    </Section>
  )
}
