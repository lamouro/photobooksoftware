import type { Id } from '@photobook/core'
import { useState } from 'react'
import type { ExportProgress } from '../../shared/exports.ts'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Progress } from '../ui/Progress.tsx'
import { exportText as text } from './text.ts'

type Props = { title: string; sessionId: Id; progress: ExportProgress }

export function Working({ title, sessionId, progress: { done, total } }: Props) {
  const [isStopping, setStopping] = useState(false)
  return (
    <Dialog
      title={title}
      message={text.keepWorking}
      onClose={() => {}}
      actions={
        <Button
          disabled={isStopping}
          onClick={() => {
            setStopping(true)
            void window.exporting.cancel(sessionId)
          }}
        >
          {isStopping ? text.stopping : text.cancel}
        </Button>
      }
    >
      <Progress label={title} done={done} total={total} />
      <p className="export-note">{isStopping ? text.stopping : text.progress(done, total)}</p>
    </Dialog>
  )
}
