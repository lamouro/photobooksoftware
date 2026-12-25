import type { ReactNode } from 'react'
import './EmptyState.css'

type Props = { title?: string; message: string; children: ReactNode }

export function EmptyState({ title, message, children }: Props) {
  return (
    <section className="empty-state">
      {title && <h1>{title}</h1>}
      <p>{message}</p>
      <div className="empty-state-actions">{children}</div>
    </section>
  )
}
