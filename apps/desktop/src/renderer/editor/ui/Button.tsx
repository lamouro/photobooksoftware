import type { ComponentProps } from 'react'
import './Button.css'

type Props = ComponentProps<'button'> & { kind?: 'primary' | 'plain' | 'quiet' }

export function Button({ kind = 'plain', ...rest }: Props) {
  return <button type="button" className={`button button-${kind}`} {...rest} />
}
