import { CircleAlert, CircleCheck, Info, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import './Banner.css'

const icons = { info: Info, good: CircleCheck, warn: TriangleAlert, bad: CircleAlert }

type Props = { kind: keyof typeof icons; message: string; children?: ReactNode }

export function Banner({ kind, message, children }: Props) {
  const Icon = icons[kind]
  return (
    <div className="banner" role={kind === 'bad' ? 'alert' : 'status'}>
      <Icon aria-hidden className={`icon banner-${kind}`} />
      <p>{message}</p>
      {children}
    </div>
  )
}
