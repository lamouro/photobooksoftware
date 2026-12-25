import { type ReactNode, useEffect, useState } from 'react'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { ShortcutList } from './ShortcutList.tsx'
import { helpText } from './text.ts'

export function useShortcutList(): { show: () => void; dialog: ReactNode } {
  const [isOpen, setOpen] = useState(false)
  const close = () => setOpen(false)
  const show = () => setOpen(true)
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key !== 'F1') return
      event.preventDefault()
      if (!document.querySelector('dialog[open]')) setOpen(true)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])
  return {
    show,
    dialog: isOpen && (
      <Dialog
        wide
        title={helpText.shortcuts}
        onClose={close}
        actions={
          <>
            <Button onClick={() => void window.home.showHelp(null)}>{helpText.open}</Button>
            <Button kind="primary" onClick={close}>
              {helpText.close}
            </Button>
          </>
        }
      >
        <ShortcutList />
      </Dialog>
    ),
  }
}
