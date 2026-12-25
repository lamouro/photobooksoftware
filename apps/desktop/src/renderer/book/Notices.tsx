import { useState, useSyncExternalStore } from 'react'
import type { Change, Editor } from '@photobook/core'
import type { OpenedBook } from '../../shared/books.ts'
import { text } from '../text.ts'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Message } from '../ui/Messages.tsx'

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

  async function saveElsewhere(): Promise<void> {
    const isSaved = await editor.retry(async (change) => {
      const reply = await window.books.saveElsewhere(sessionId, change)
      if (reply?.saved) setLost(reply.lostPhotos?.length ?? 0)
      return reply
    })
    if (isSaved) onSavedElsewhere()
  }

  const findAgain = (change: Change) => window.books.findAgain(sessionId, change)

  return (
    <>
      {viewing && readOnly && (
        <Message kind="info" message={text.viewing[viewing]}>
          <Button onClick={() => void saveElsewhere()}>{text.saveCopy}</Button>
        </Message>
      )}
      {crashedAt && !seen.includes('crash') && (
        <Message kind="info" message={text.crashed(crashedAt)} onClose={() => dismiss('crash')} />
      )}
      {recovered && !seen.includes('recovered') && (
        <Message
          kind="warn"
          message={text.recovered(recovered.backupAt)}
          onClose={() => dismiss('recovered')}
        >
          <Button onClick={() => setShowing(true)}>{text.seeMissing}</Button>
        </Message>
      )}
      {(opened.lowSpace || lowSpace) && !seen.includes('space') && (
        <Message kind="warn" message={text.lowSpace} onClose={() => dismiss('space')} />
      )}
      {lost > 0 && !seen.includes('lost') && (
        <Message kind="warn" message={text.lostInCopy(lost)} onClose={() => dismiss('lost')} />
      )}
      {failure && !readOnly && (
        <Message kind="bad" message={text.notSaved(failure)}>
          {failure === 'moved' ? (
            <Button onClick={() => void editor.retry(findAgain)}>{text.findBook}</Button>
          ) : (
            <Button onClick={() => void editor.retry()}>{text.tryAgain}</Button>
          )}
          <Button onClick={() => void saveElsewhere()}>
            {failure === 'moved' ? text.saveNewCopy : text.saveElsewhere}
          </Button>
        </Message>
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
