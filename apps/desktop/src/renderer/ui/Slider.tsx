import { useId } from 'react'
import './Field.css'
import './Slider.css'

type Props = {
  label: string
  value: number
  min: number
  max: number
  step: number
  show: (value: number) => string
  onChange: (value: number) => void
}

export function Slider({ label, value, show, onChange, ...range }: Props) {
  const id = useId()
  return (
    <div className="field">
      <div className="slider-top">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id}>{show(value)}</output>
      </div>
      <input
        id={id}
        type="range"
        className="slider"
        value={value}
        aria-valuetext={show(value)}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        {...range}
      />
    </div>
  )
}
