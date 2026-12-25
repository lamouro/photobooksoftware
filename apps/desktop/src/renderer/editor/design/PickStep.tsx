import type { Id } from '@photobook/core'
import type { Weighed } from '@photobook/layouts'
import { useId, useRef } from 'react'
import { flushSync } from 'react-dom'
import { photoAddress } from '../../book/address.ts'
import { text } from './draft-text.ts'

export type Shown = Weighed & { isMoved: boolean }

type Props = {
  sessionId: Id
  picked: Shown[]
  left: Shown[]
  onMove: (photoId: Id) => void
}

const reasonOf = ({ photo, reason, isMoved }: Shown): string => {
  if (isMoved) return text.moved
  if (reason === 'looked') return photo.aiScore?.reason ?? ''
  return reason === 'stars' ? text.starred(photo.rating) : text.whys[reason]
}

export function PickStep({ sessionId, picked, left, onMove }: Props) {
  const id = useId()
  const columns = useRef<HTMLDivElement>(null)

  function move(photoId: Id, side: number, index: number): void {
    flushSync(() => onMove(photoId))
    const buttons = columns.current?.children[side]?.querySelectorAll('button')
    buttons?.[Math.min(index, buttons.length - 1)]?.focus()
  }

  return (
    <div className="picks" ref={columns}>
      {[
        { title: text.picked(picked.length), photos: picked },
        { title: text.notPicked(left.length), photos: left },
      ].map(({ title, photos }, side) => (
        <section key={side} aria-label={title}>
          <h3>{title}</h3>
          <ul>
            {photos.map((shown, index) => {
              const { photo } = shown
              const reason = reasonOf(shown)
              return (
                <li key={photo.id}>
                  <button
                    type="button"
                    aria-label={(side ? text.pickIt : text.leaveOut)(photo.name)}
                    aria-describedby={`${id}-${side}-${index}`}
                    onClick={() => move(photo.id, side, index)}
                  >
                    <img alt="" loading="lazy" src={photoAddress(sessionId, photo, 'thumbnail')} />
                    <span id={`${id}-${side}-${index}`}>{reason}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}
