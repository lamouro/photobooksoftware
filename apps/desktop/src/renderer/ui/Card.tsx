import type { ComponentProps, ReactNode } from 'react'
import './Card.css'

type Props = Omit<ComponentProps<'button'>, 'title'> & {
  picture: ReactNode
  title: string
  details: string[]
  menu: ReactNode
  dimmed: boolean
}

export function Card({ picture, title, details, menu, dimmed, children, ...open }: Props) {
  return (
    <article className="card">
      <button type="button" className="card-open" {...open}>
        <span className={dimmed ? 'card-picture card-dimmed' : 'card-picture'}>{picture}</span>
        <span className="card-title">{title}</span>
        {details.map((detail) => (
          <span key={detail} className="card-detail">
            {detail}
          </span>
        ))}
      </button>
      <div className="card-tools">
        {children}
        {menu}
      </div>
    </article>
  )
}
