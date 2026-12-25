import './Tooltip.css'

export function Tooltip({ id, text }: { id: string; text: string }) {
  return (
    <span id={id} popover="hint" className="tooltip">
      {text}
    </span>
  )
}
