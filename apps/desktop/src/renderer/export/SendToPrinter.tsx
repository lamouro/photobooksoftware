import { type Book, type Id, newId, type Order, orderChecklist } from '@photobook/core'
import { Trash2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { Banner } from '../check/ui/Banner.tsx'
import { Button } from '../check/ui/Button.tsx'
import { Dialog } from '../check/ui/Dialog.tsx'
import { Field } from '../check/ui/Field.tsx'
import { IconButton } from '../check/ui/IconButton.tsx'
import './SendToPrinter.css'
import { printText as text } from './text.ts'

type Props = {
  book: Book
  sessionId: Id
  files: string[]
  onOrders: (orders: Order[]) => void
  onExport: () => void
  onClose: () => void
}

const part = (value: number) => String(value).padStart(2, '0')

function today(): string {
  const now = new Date()
  return `${now.getFullYear()}-${part(now.getMonth() + 1)}-${part(now.getDate())}`
}

const dayOf = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en', { dateStyle: 'medium' })

export function SendToPrinter({ book, sessionId, files, onOrders, onExport, onClose }: Props) {
  const [number, setNumber] = useState('')
  const [placedOn, setPlacedOn] = useState(today)
  const [isLost, setLost] = useState(false)
  const orders = book.orders ?? []
  const hasUpload = book.spec.profile.id === 'blurb-style'

  function save(event: FormEvent): void {
    event.preventDefault()
    onOrders([...orders, { id: newId(), number: number.trim(), placedOn }])
    setNumber('')
  }

  return (
    <Dialog
      wide
      title={text.title}
      onClose={onClose}
      actions={<Button onClick={onClose}>{text.close}</Button>}
    >
      <section className="printer-step">
        <h3>{text.files}</h3>
        {files.length ? (
          <>
            <ul>
              {files.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
            <Button onClick={() => void window.exporting.showFiles(sessionId)}>
              {text.showFiles}
            </Button>
          </>
        ) : (
          <>
            <p>{text.noFiles}</p>
            <Button kind="primary" onClick={onExport}>
              {text.makeFiles}
            </Button>
          </>
        )}
      </section>
      <section className="printer-step">
        <h3>{text.choices}</h3>
        <dl>
          {orderChecklist(book).map(({ name, value }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="printer-step">
        <h3>{text.upload}</h3>
        <p>{hasUpload ? text.uploadHelp : text.otherPrinter}</p>
        {hasUpload && (
          <Button
            kind={files.length ? 'primary' : 'plain'}
            onClick={() => {
              setLost(false)
              window.exporting.openUploadPage().catch(() => setLost(true))
            }}
          >
            {text.openUpload}
          </Button>
        )}
        {isLost && <Banner kind="bad" message={text.uploadFailed} />}
      </section>
      <section className="printer-step">
        <h3>{text.look}</h3>
        <dl>
          {text.lookAt.map(([name, help]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{help}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="printer-step">
        <h3>{text.order}</h3>
        {orders.length > 0 && (
          <ul className="printer-orders">
            {orders.map((order) => (
              <li key={order.id}>
                <span>
                  {order.number}, {dayOf(order.placedOn)}
                </span>
                <IconButton
                  icon={Trash2}
                  label={text.remove(order.number)}
                  onClick={() => onOrders(orders.filter(({ id }) => id !== order.id))}
                />
              </li>
            ))}
          </ul>
        )}
        <form className="printer-order" onSubmit={save}>
          <Field
            label={text.number}
            maxLength={200}
            value={number}
            onChange={(event) => setNumber(event.target.value)}
          />
          <Field
            label={text.placedOn}
            type="date"
            value={placedOn}
            onChange={(event) => setPlacedOn(event.target.value)}
          />
          <Button type="submit" disabled={!number.trim() || !placedOn}>
            {text.add}
          </Button>
        </form>
      </section>
    </Dialog>
  )
}
