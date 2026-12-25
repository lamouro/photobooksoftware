import { type ReactNode, useEffect, useId, useRef } from 'react'
import './Dialog.css'

type Props = {
  title: string
  message?: string
  wide?: boolean
  onClose: () => void
  children?: ReactNode
  actions: ReactNode
}

export function Dialog({ title, message, wide = false, onClose, children, actions }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className={wide ? 'dialog dialog-wide' : 'dialog'}
      aria-labelledby={`${id}-title`}
      aria-describedby={message && `${id}-message`}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      {message && <p id={`${id}-message`}>{message}</p>}
      {children && <div className="dialog-content">{children}</div>}
      <div className="dialog-actions">{actions}</div>
    </dialog>
  )
}
