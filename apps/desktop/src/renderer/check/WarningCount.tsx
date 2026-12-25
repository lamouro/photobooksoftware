import { CircleCheck, TriangleAlert } from 'lucide-react'
import './WarningCount.css'
import { checkText as text } from './text.ts'
import type { CheckState } from './useCheck.ts'

export function WarningCount({
  warnings,
  failed,
  onOpen,
}: Omit<CheckState, 'busy'> & { onOpen: () => void }) {
  const open = warnings?.filter(({ accepted, level }) => !accepted && level !== 'note')
  const amount = open?.length ?? 0
  const Icon = open && !amount ? CircleCheck : TriangleAlert
  return (
    <button
      type="button"
      className={`button button-quiet warning-count ${amount ? 'check-warn' : 'check-info'}`}
      onClick={onOpen}
    >
      {(open ?? failed) && <Icon aria-hidden className="icon" />}
      {open ? text.count(amount) : failed ? text.notChecked : text.counting}
    </button>
  )
}
