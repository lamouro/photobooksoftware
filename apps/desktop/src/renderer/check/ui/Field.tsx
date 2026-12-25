import { type ComponentProps, useId } from 'react'
import './Field.css'

type Props = ComponentProps<'input'> & { label: string; help?: string }

export function Field({ label, help, ...rest }: Props) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="control" aria-describedby={help && `${id}-help`} {...rest} />
      {help && (
        <p id={`${id}-help`} className="field-help">
          {help}
        </p>
      )}
    </div>
  )
}
