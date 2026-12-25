import {
  resizableSizes,
  applyCommands,
  difference,
  fitChoices,
  isTrade,
  papersFor,
  sizeOf,
  spreadIndexOf,
} from '@photobook/core'
import { isSameShape, resizeBook } from '@photobook/layouts'
import { useState } from 'react'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { Select } from '../../ui/Select.tsx'
import { Switch } from '../../ui/Switch.tsx'
import { type Desk, spineNote } from './desk.ts'
import { withFittedText } from './drafting.ts'
import { allLayouts } from './saved.ts'
import { text } from './text.ts'

function ResizeDialog({ desk, onClose }: { desk: Desk; onClose: () => void }) {
  const { book, sessionId, commit, flush, open, tell } = desk
  const { spec } = book
  const [choices, setChoices] = useState({
    size: spec.size,
    cover: spec.cover,
    paper: spec.paper,
    inside: spec.inside ?? 'color',
  })
  const [isCopy, setCopy] = useState(true)
  const [isWorking, setWorking] = useState(false)
  const [hasFailed, setFailed] = useState(false)
  const { size, cover, paper, inside } = choices
  const isNew =
    size !== spec.size ||
    cover !== spec.cover ||
    paper !== spec.paper ||
    inside !== (spec.inside ?? 'color')
  const result = resizeBook(book, choices, allLayouts(book))
  const problem = 'problem' in result ? text.tooLong(result.problem, result.tooMany) : null
  const same = isSameShape(spec, { ...spec, trim: sizeOf(size).trim })
  const choose = (values: Partial<typeof choices>) =>
    setChoices((now) => fitChoices({ ...now, ...values }))

  async function start() {
    if ('problem' in result) return
    setWorking(true)
    setFailed(false)
    try {
      const commands =
        size === spec.size ? result.commands : await withFittedText(book, result.commands)
      if (isCopy) {
        const name = text.copyOf(book.title, sizeOf(size).name)
        const change = difference(book, applyCommands(book, commands))
        await flush()
        const reply = await window.books.copyWith(sessionId, change, name)
        if (!reply.opened) throw new Error(reply.reason)
        await window.books.show(reply.sessionId)
      } else if (!commit(commands, text.steps.size)) return
      const orders = result.review.flatMap(
        (id) => book.pages.find((page) => page.id === id)?.order ?? [],
      )
      if (orders[0] !== undefined && !isCopy) open(spreadIndexOf(book, result.review[0] ?? ''))
      const notes = [
        ...(orders.length ? [text.review(text.pageList(orders.map((order) => order + 1)))] : []),
        ...spineNote(book, commands),
      ]
      if (notes.length) tell(notes.join(' '))
      onClose()
    } catch {
      setFailed(true)
    } finally {
      setWorking(false)
    }
  }

  return (
    <Dialog
      title={text.resize}
      message={text.resizeHelp}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{text.cancel}</Button>
          <Button
            kind="primary"
            disabled={!isNew || problem !== null || isWorking}
            onClick={() => void start()}
          >
            {isWorking ? text.working : text.start}
          </Button>
        </>
      }
    >
      <Select
        label={text.size}
        value={size}
        options={resizableSizes.map(({ id, name }) => [id, name])}
        onChange={(next) => choose({ size: next })}
      />
      <div className="pairs">
        <Select
          label={text.cover}
          value={cover}
          options={sizeOf(size).covers.map((key) => [key, text.covers[key]])}
          onChange={(next) => choose({ cover: next })}
        />
        <Select
          label={text.paper}
          value={paper}
          options={papersFor(cover, size).map((key) => [key, text.papers[key]])}
          onChange={(next) => choose({ paper: next })}
        />
      </div>
      {isTrade(size) && (
        <Select
          label={text.inside}
          value={inside}
          options={(['color', 'mono'] as const).map((key) => [key, text.insides[key]])}
          onChange={(next) => choose({ inside: next })}
        />
      )}
      <Switch label={text.onCopy} help={text.onCopyHelp} checked={isCopy} onChange={setCopy} />
      {size !== spec.size && !problem && <p>{same ? text.scaled : text.relaid}</p>}
      {problem && <p role="alert">{problem}</p>}
      {hasFailed && <p role="alert">{text.resizeFailed}</p>}
    </Dialog>
  )
}

export function ResizeButton({ desk }: { desk: Desk }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <>
      <Button disabled={desk.readOnly} onClick={() => setOpen(true)}>
        {text.resize}
      </Button>
      {isOpen && <ResizeDialog desk={desk} onClose={() => setOpen(false)} />}
    </>
  )
}
