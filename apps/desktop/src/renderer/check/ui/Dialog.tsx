import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from 'react'
import './Dialog.css'

type Props = {
  title: string
  message?: string
  wide?: boolean
  onClose: () => void
  onKeyDown?: (event: KeyboardEvent) => void
  children?: ReactNode
  actions: ReactNode
}

export function Dialog(props: Props) {
  const { title, message, wide = false, onClose, onKeyDown, children, actions } = props
  const hasKeys = Boolean(onKeyDown)
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    if (hasKeys) element?.focus()
    return () => element?.close()
  }, [hasKeys])
  return (
    <dialog
      ref={dialog}
      className={wide ? 'dialog dialog-wide' : 'dialog'}
      aria-labelledby={`${id}-title`}
      aria-describedby={message && `${id}-message`}
      onKeyDown={onKeyDown}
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
