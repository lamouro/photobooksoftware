import { useState, useSyncExternalStore } from 'react'
import type { Editor } from '@photobook/core'
import type { OpenedBook } from '../../shared/books.ts'
import { text } from '../text.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'

type Props = {
  opened: OpenedBook
  editor: Editor
  readOnly: boolean
  onSavedElsewhere: () => void
}

export function Notices({ opened, editor, readOnly, onSavedElsewhere }: Props) {
  const { sessionId, crashedAt, recovered, lostPhotos, viewing } = opened
  const { failure, lowSpace } = useSyncExternalStore(editor.subscribe, editor.state)
  const [seen, setSeen] = useState<string[]>([])
  const [showing, setShowing] = useState(false)
  const [lost, setLost] = useState(0)
  const dismiss = (name: string) => setSeen((names) => [...names, name])
  const gotIt = (name: string) => <Button onClick={() => dismiss(name)}>{text.gotIt}</Button>

  async function saveElsewhere(): Promise<void> {
    const isSaved = await editor.retry(async (change) => {
      const reply = await window.books.saveElsewhere(sessionId, change)
      if (reply?.saved) setLost(reply.lostPhotos?.length ?? 0)
      return reply
    })
    if (isSaved) onSavedElsewhere()
  }

  return (
    <>
      {viewing && readOnly && (
        <Banner kind="info" message={text.viewing[viewing]}>
          <Button onClick={() => void saveElsewhere()}>{text.saveCopy}</Button>
        </Banner>
      )}
      {crashedAt && !seen.includes('crash') && (
        <Banner kind="info" message={text.crashed(crashedAt)}>
          {gotIt('crash')}
        </Banner>
      )}
      {recovered && !seen.includes('recovered') && (
        <Banner kind="warn" message={text.recovered(recovered.backupAt)}>
          <Button onClick={() => setShowing(true)}>{text.seeMissing}</Button>
          {gotIt('recovered')}
        </Banner>
      )}
      {(opened.lowSpace || lowSpace) && !seen.includes('space') && (
        <Banner kind="warn" message={text.lowSpace}>
          {gotIt('space')}
        </Banner>
      )}
      {lost > 0 && !seen.includes('lost') && (
        <Banner kind="warn" message={text.lostInCopy(lost)}>
          {gotIt('lost')}
        </Banner>
      )}
      {failure && !readOnly && (
        <Banner kind="bad" message={text.notSaved(failure)}>
          <Button onClick={() => void editor.retry()}>{text.tryAgain}</Button>
          <Button onClick={() => void saveElsewhere()}>{text.saveElsewhere}</Button>
        </Banner>
      )}
      {showing && (
        <Dialog
          title={text.missingTitle}
          message={lostPhotos.length ? text.missingPhotos : text.nothingMissing}
          onClose={() => setShowing(false)}
          actions={
            <Button kind="primary" onClick={() => setShowing(false)}>
              {text.close}
            </Button>
          }
        >
          {lostPhotos.length > 0 && (
            <ul className="book-files">
              {lostPhotos.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          )}
        </Dialog>
      )}
    </>
  )
}
