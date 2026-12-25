import type { Id } from '@photobook/core'
import { useState } from 'react'
import type { ExportProgress } from '../../shared/exports.ts'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Progress } from '../ui/Progress.tsx'
import { exportText as text } from './text.ts'
import type { Closing } from './useRun.ts'

type Props = { title: string; sessionId: Id; progress: ExportProgress; closing: Closing }

export function Working({ title, sessionId, progress: { done, total }, closing }: Props) {
  const [isStopping, setStopping] = useState(false)
  const stop = () => {
    setStopping(true)
    void window.exporting.cancel(sessionId)
  }
  if (closing.isAsked) {
    return (
      <Dialog
        key="closing"
        title={text.stillWorking}
        message={text.closeWhen}
        onClose={() => closing.answer(false)}
        actions={
          <>
            <Button
              onClick={() => {
                closing.answer(true)
                stop()
              }}
            >
              {text.cancelAndClose}
            </Button>
            <Button kind="primary" onClick={() => closing.answer(true)}>
              {text.waitAndClose}
            </Button>
          </>
        }
      />
    )
  }
  return (
    <Dialog
      key="working"
      title={title}
      message={text.keepWorking}
      onClose={() => {}}
      actions={
        <Button disabled={isStopping} onClick={stop}>
          {isStopping ? text.stopping : text.cancel}
        </Button>
      }
    >
      <Progress label={title} done={done} total={total} />
      <p className="export-note">{isStopping ? text.stopping : text.progress(done, total)}</p>
    </Dialog>
  )
}
