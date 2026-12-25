import type { LucideIcon } from 'lucide-react'
import { type ComponentProps, useId } from 'react'
import './IconButton.css'
import { Tooltip } from './Tooltip.tsx'

type Props = Omit<ComponentProps<'button'>, 'children'> & { icon: LucideIcon; label: string }

export function IconButton({ icon: Icon, label, ...rest }: Props) {
  const id = useId()
  return (
    <>
      <button
        type="button"
        className="icon-button"
        aria-label={label}
        {...{ interestfor: id }}
        {...rest}
      >
        <Icon aria-hidden className="icon" />
      </button>
      <Tooltip id={id} text={label} />
    </>
  )
}
