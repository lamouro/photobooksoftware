import {
  type ComponentProps,
  useEffect,
  useEffectEvent,
  useId,
  useState,
  useSyncExternalStore,
} from 'react'
import { createPortal } from 'react-dom'
import { text } from '../text.ts'
import { Banner } from './Banner.tsx'
import { Button } from './Button.tsx'
import './Messages.css'

type Shown = { place: HTMLElement | null; ids: string[] }

const readingTime = 6000
let shown: Shown = { place: null, ids: [] }
const listeners = new Set<() => void>()
const change = (values: Partial<Shown>) => {
  shown = { ...shown, ...values }
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const setPlace = (place: HTMLElement | null) => change({ place })

export const Messages = () => <div ref={setPlace} className="messages" aria-live="polite" />

type Props = ComponentProps<typeof Banner> & { onClose?: () => void }

export function Message({ onClose, children, ...banner }: Props) {
  const id = useId()
  const { place, ids } = useSyncExternalStore(subscribe, () => shown)
  const [isHeld, setHeld] = useState(false)
  const isPassing = banner.kind === 'good' && !children && onClose !== undefined
  const leave = useEffectEvent(() => onClose?.())

  useEffect(() => {
    change({ ids: [...shown.ids, id] })
    return () => change({ ids: shown.ids.filter((each) => each !== id) })
  }, [id])
  useEffect(() => {
    if (!isPassing || isHeld) return undefined
    const wait = setTimeout(() => leave(), readingTime)
    return () => clearTimeout(wait)
  }, [isPassing, isHeld])

  if (!place || ids.at(-1) !== id) return null
  return createPortal(
    <div
      className={isPassing ? 'message-passing' : undefined}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <Banner {...banner}>
        {children}
        {onClose && <Button onClick={onClose}>{text.gotIt}</Button>}
      </Banner>
    </div>,
    place,
  )
}
