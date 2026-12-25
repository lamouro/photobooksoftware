import { useId } from 'react'
import './Switch.css'

type Props = {
  label: string
  help?: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export function Switch({ label, help, checked, onChange }: Props) {
  const id = useId()
  return (
    <div className="switch">
      <input
        id={id}
        type="checkbox"
        role="switch"
        checked={checked}
        aria-checked={checked}
        aria-describedby={help && `${id}-help`}
        onChange={(event) => onChange(event.target.checked)}
      />
      <label htmlFor={id}>{label}</label>
      {help && (
        <p id={`${id}-help`} className="switch-help">
          {help}
        </p>
      )}
    </div>
  )
}
