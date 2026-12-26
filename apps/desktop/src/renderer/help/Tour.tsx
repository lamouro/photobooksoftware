import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '../ui/Button.tsx'
import { helpText } from './text.ts'
import './help.css'

type TipProps = { index: number; takesFocus: boolean; onNext: () => void; onEnd: () => void }

const { tips } = helpText
const buttonNamed = (name: string) =>
  [...document.querySelectorAll('button')].findLast(
    (button) => (button.ariaLabel ?? button.textContent).trim() === name,
  )

function Tip({ index, takesFocus, onNext, onEnd }: TipProps) {
  const tip = useRef<HTMLDivElement>(null)
  const { button, words } = tips[index]!
  const isLast = index === tips.length - 1
  const end = useEffectEvent(onEnd)
  useEffect(() => {
    const element = tip.current!
    const source = buttonNamed(button)
    const close = ({ newState }: ToggleEvent) => {
      if (newState === 'closed') end()
    }
    element.showPopover(source && { source })
    if (takesFocus) element.querySelector('button')?.focus()
    const leave = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      end()
    }
    window.addEventListener('keydown', leave, true)
    const watch = new MutationObserver(() => {
      if (source && !source.isConnected) end()
    })
    watch.observe(document.body, { childList: true, subtree: true })
    const wait = setTimeout(() => element.addEventListener('toggle', close))
    return () => {
      clearTimeout(wait)
      watch.disconnect()
      element.removeEventListener('toggle', close)
      window.removeEventListener('keydown', leave, true)
    }
  }, [button, takesFocus])
  return (
    <div
      ref={tip}
      popover="auto"
      className={index ? 'tip' : 'tip tip-above'}
      role="group"
      aria-label={helpText.tour}
    >
      <p aria-live="polite">{words}</p>
      <div>
        <span>{helpText.tip(index + 1, tips.length)}</span>
        {!isLast && <Button onClick={onEnd}>{helpText.end}</Button>}
        <Button kind="primary" onClick={isLast ? onEnd : onNext}>
          {isLast ? helpText.finish : helpText.next}
        </Button>
      </div>
    </div>
  )
}

export function Tour({ takesFocus, onEnd }: { takesFocus: boolean; onEnd: () => void }) {
  const [index, setIndex] = useState(0)
  return (
    <Tip
      key={index}
      index={index}
      takesFocus={takesFocus || index > 0}
      onNext={() => setIndex(index + 1)}
      onEnd={onEnd}
    />
  )
}
