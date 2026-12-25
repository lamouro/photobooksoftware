import { useState } from 'react'
import { text } from '../text.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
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
      <Banner kind="info" message={message}>
        {total > 0 && <span>{text.progress(done, total)}</span>}
        <Progress label={text.adding} done={done} total={total} />
        <Button onClick={cancel}>{text.cancel}</Button>
      </Banner>
    )
  }
  if (!summary) return null
  const { failure, skipped } = summary
  const kind = failure ? 'bad' : skipped.length ? 'warn' : 'good'
  return (
    <>
      <Banner kind={kind} message={text.imported(summary)}>
        {skipped.length > 0 && <Button onClick={() => setShowing(true)}>{text.seeWhich}</Button>}
        <Button onClick={dismiss}>{text.gotIt}</Button>
      </Banner>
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
