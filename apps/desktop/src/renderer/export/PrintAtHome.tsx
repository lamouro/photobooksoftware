import type { Book, Id } from '@photobook/core'
import { useState } from 'react'
import type { HomeLayout, PageRange } from '../../shared/exports.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Choices, isRange, RangeFields } from './choices.tsx'
import { exportText, homeText as text } from './text.ts'
import { useRun } from './useRun.ts'
import { Working } from './Working.tsx'

type Props = {
  book: Book
  sessionId: Id
  beforeExport: () => Promise<boolean>
  onClose: () => void
}

export function PrintAtHome({ book, sessionId, beforeExport, onClose }: Props) {
  const [layout, setLayout] = useState<HomeLayout>('fit')
  const [range, setRange] = useState<PageRange | null>(null)
  const pages = book.pages.length
  const { run, closing, start } = useRun(beforeExport, () =>
    window.exporting.printAtHome(sessionId, { layout, range }),
  )
  if (run.kind === 'running') {
    return <Working title={text.working} sessionId={sessionId} progress={run} closing={closing} />
  }
  return (
    <Dialog
      title={text.title}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{exportText.close}</Button>
          <Button kind="primary" disabled={!isRange(range, pages)} onClick={start}>
            {text.start}
          </Button>
        </>
      }
    >
      {run.kind === 'printed' && <Banner kind="good" message={text.printed} />}
      {run.kind === 'cancelled' && <Banner kind="info" message={text.cancelled} />}
      {run.kind === 'notSaved' && <Banner kind="bad" message={text.notSaved} />}
      {run.kind === 'failed' && <Banner kind="bad" message={exportText.failure(run, book)} />}
      <Choices legend={text.layout} value={layout} options={text.layouts} onChange={setLayout} />
      {layout === 'booklet' && <p className="export-note">{text.booklet}</p>}
      <RangeFields range={range} pages={pages} onChange={setRange} />
    </Dialog>
  )
}
