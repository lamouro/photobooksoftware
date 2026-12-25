import { useState } from 'react'
import type { Editor, Id } from '@photobook/core'
import type { OpenedBook } from '../../shared/books.ts'
import { text } from '../text.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Progress } from '../ui/Progress.tsx'

export type Compacted = { freed: number; kept: number }
type Props = {
  editor: Editor
  sessionId: Id
  onDone: (opened: OpenedBook, result: Compacted) => void
  onClose: () => void
}

export function Compact({ editor, sessionId, onDone, onClose }: Props) {
  const [state, setState] = useState<'asking' | 'working' | 'failed'>('asking')

  async function compact(): Promise<void> {
    setState('working')
    try {
      if (!(await editor.flush())) throw new Error('The last change is not saved')
      const result = await window.books.compact(sessionId)
      const opened = await window.books.current()
      if (!opened) throw new Error('The book is closed')
      onDone(opened, result)
    } catch {
      setState('failed')
    }
  }

  return (
    <Dialog
      title={text.compactTitle}
      message={text.compactMessage}
      onClose={state === 'working' ? () => {} : onClose}
      actions={
        <>
          <Button disabled={state === 'working'} onClick={onClose}>
            {text.cancel}
          </Button>
          <Button kind="primary" disabled={state === 'working'} onClick={() => void compact()}>
            {text.compact}
          </Button>
        </>
      }
    >
      {state === 'working' && <Progress label={text.compacting} done={0} total={0} />}
      {state === 'failed' && <Banner kind="bad" message={text.notCompacted} />}
    </Dialog>
  )
}
