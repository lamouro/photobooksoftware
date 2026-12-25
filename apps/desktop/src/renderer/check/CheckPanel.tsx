import type { Fix, Warning } from '@photobook/render/check'
import { CircleAlert, CircleCheck, Info, TriangleAlert, X } from 'lucide-react'
import './CheckPanel.css'
import './WarningCount.css'
import { checkText as text } from './text.ts'
import { Button } from '../ui/Button.tsx'
import { IconButton } from '../ui/IconButton.tsx'
import type { CheckState } from './useCheck.ts'

type Actions = {
  onShow: (warning: Warning) => void
  onFix: (fix: Fix) => void
  onAccept: (warning: Warning) => void
  onHelp: (help: NonNullable<Warning['help']>) => void
  readOnly?: boolean
}
type Props = CheckState & Actions & { onClose: () => void }

const icons = { bad: CircleAlert, warn: TriangleAlert, info: Info }
const levels = ['stop', 'warning', 'note'] as const

function Entry({ warning, ...actions }: Actions & { warning: Warning }) {
  const { tone, place, message, pageId, fixes, help, level, accepted } = warning
  const { onShow, onFix, onAccept, onHelp, readOnly = false } = actions
  const Icon = icons[tone]
  const named = (name: string) => ({ 'aria-label': `${name}, ${place}`, children: name })
  return (
    <li className="check-entry">
      <Icon aria-hidden className={`icon check-${tone}`} />
      <div>
        <h4>{place}</h4>
        <p>{message}</p>
        <div className="check-actions">
          {pageId && <Button {...named(text.show)} onClick={() => onShow(warning)} />}
          {help && (
            <Button {...named(text.help[help])} disabled={readOnly} onClick={() => onHelp(help)} />
          )}
          {fixes.map((fix) => (
            <Button
              key={fix.name}
              {...named(fix.name)}
              disabled={readOnly}
              onClick={() => onFix(fix)}
            />
          ))}
          {!readOnly && level === 'warning' && !accepted && (
            <Button {...named(text.keep)} onClick={() => onAccept(warning)} />
          )}
        </div>
      </div>
    </li>
  )
}

export function CheckPanel({ warnings, failed, busy, onClose, ...actions }: Props) {
  const open = (warnings ?? []).filter(({ accepted }) => !accepted)
  const accepted = (warnings ?? []).filter((warning) => warning.accepted)
  const byLevel = levels.map((level) => ({
    level,
    entries: open.filter((warning) => warning.level === level),
  }))
  const [stops = 0, unsure = 0, notes = 0] = byLevel.map(({ entries }) => entries.length)
  const list = (entries: Warning[]) => (
    <ul>
      {entries.map((warning) => (
        <Entry key={warning.id} warning={warning} {...actions} />
      ))}
    </ul>
  )
  return (
    <aside className="check" aria-label={text.title} aria-busy={busy}>
      <header>
        <h2>{text.title}</h2>
        <IconButton icon={X} label={text.close} onClick={onClose} />
      </header>
      <p role="status" className="check-summary">
        {failed && text.failed}
        {!failed && !warnings && text.checking}
        {warnings && warnings.length > 0 && text.summary(stops, unsure, notes)}
      </p>
      {warnings?.length === 0 && (
        <div className="check-clean">
          <CircleCheck aria-hidden className="icon" />
          <h3>{text.clean}</h3>
          <p>{text.cleanHelp}</p>
        </div>
      )}
      <div className="check-list">
        {byLevel
          .filter(({ entries }) => entries.length)
          .map(({ level, entries }) => (
            <section key={level}>
              <h3>{text.groups[level]}</h3>
              {list(entries)}
            </section>
          ))}
        {accepted.length > 0 && (
          <details>
            <summary>{text.accepted(accepted.length)}</summary>
            {list(accepted)}
          </details>
        )}
      </div>
    </aside>
  )
}
