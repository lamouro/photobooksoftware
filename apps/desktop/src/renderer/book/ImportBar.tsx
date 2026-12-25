import { useState } from 'react'
import { text } from '../text.ts'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Message } from '../ui/Messages.tsx'
import { Progress } from '../ui/Progress.tsx'
import type { Importer } from './useImport.ts'

export function ImportBar({ importer }: { importer: Importer }) {
  const { progress, summary, cancel, dismiss } = importer
  const [showing, setShowing] = useState(false)
  if (progress) {
    const { name, waiting, unpacking, done, total } = progress
    const message = waiting
      ? text.waitingFor(name)
      : unpacking
        ? text.unpacking(name)
        : text.addingPhoto(name)
    return (
      <Message key="progress" kind="info" message={message}>
        {total > 0 && <span>{text.progress(done, total)}</span>}
        <Progress label={text.adding} done={done} total={total} />
        <Button onClick={cancel}>{text.cancel}</Button>
      </Message>
    )
  }
  if (!summary) return null
  const { failure, skipped } = summary
  const kind = failure ? 'bad' : skipped.length ? 'warn' : 'good'
  return (
    <>
      <Message kind={kind} message={text.imported(summary)} onClose={dismiss}>
        {skipped.length > 0 && <Button onClick={() => setShowing(true)}>{text.seeWhich}</Button>}
      </Message>
      {showing && (
        <Dialog
          title={text.notAdded}
          onClose={() => setShowing(false)}
          actions={
            <Button kind="primary" onClick={() => setShowing(false)}>
              {text.close}
            </Button>
          }
        >
          <ul className="book-files">
            {skipped.map(({ name, reason }, index) => (
              <li key={`${index} ${name}`}>
                {name}
                <span>{text.skipReason(reason)}</span>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
    </>
  )
}
