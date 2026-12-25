import type { LucideIcon } from 'lucide-react'
import { type ComponentProps, useId } from 'react'
import './IconButton.css'
import { Tooltip } from './Tooltip.tsx'

type Props = Omit<ComponentProps<'button'>, 'children'> & {
  icon: LucideIcon
  label: string
  words?: string | undefined
}

export function IconButton({ icon: Icon, label, words, ...rest }: Props) {
  const id = useId()
  return (
    <>
      <button
        type="button"
        className={words ? 'icon-button with-words' : 'icon-button'}
        aria-label={label}
        {...{ interestfor: id }}
        {...rest}
      >
        <Icon aria-hidden className="icon" />
        {words && <span className="words">{words}</span>}
      </button>
      <Tooltip id={id} text={label} />
    </>
  )
}
