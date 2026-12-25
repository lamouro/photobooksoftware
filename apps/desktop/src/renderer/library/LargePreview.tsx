import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { KeyboardEvent } from 'react'
import { fromPoints, type Id, type Photo, toPoints } from '@photobook/core'
import { photoAddress } from '../book/address.ts'
import { useBook } from '../book/BookContext.ts'
import { useSettings } from '../settings.ts'
import { text } from '../text.ts'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { IconButton } from '../ui/IconButton.tsx'

type Props = {
  photo: Photo
  pages: { id: Id; name: string }[]
  onStep: (step: number) => void
  onShowPage: (pageId: Id) => void
  onKey: (event: KeyboardEvent) => void
  onClose: () => void
}

const goodDots = 200
const steps: Record<string, number> = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }

export function LargePreview({ photo, pages, onStep, onShowPage, onKey, onClose }: Props) {
  const { sessionId } = useBook()
  const { units } = useSettings()
  const { name, width, height, takenAt, dateFrom, camera } = photo
  const printed = [width, height].map((side) =>
    fromPoints(toPoints(side / goodDots, 'in'), units).toFixed(1),
  )
  const isGuess = dateFrom === 'filename' || dateFrom === 'file'

  function press(event: KeyboardEvent): void {
    const step = steps[event.key]
    if (event.key === ' ' && event.target instanceof HTMLButtonElement) return
    if (!step && event.key !== ' ') {
      onKey(event)
      return
    }
    event.preventDefault()
    if (step) onStep(step)
    else onClose()
  }

  return (
    <Dialog
      wide
      title={name}
      onClose={onClose}
      onKeyDown={press}
      actions={
        <Button kind="primary" onClick={onClose}>
          {text.close}
        </Button>
      }
    >
      <div className="large-photo">
        <IconButton icon={ChevronLeft} label={text.previousPhoto} onClick={() => onStep(-1)} />
        <img src={photoAddress(sessionId, photo, 'preview')} alt={name} />
        <IconButton icon={ChevronRight} label={text.nextPhoto} onClick={() => onStep(1)} />
      </div>
      <dl className="large-facts">
        <dt>{text.dateTaken}</dt>
        <dd>
          {takenAt ? text.dateOf(takenAt) : text.noDate}
          {takenAt && isGuess && ` (${text.guessedDate})`}
        </dd>
        <dt>{text.pixels}</dt>
        <dd>{`${width} × ${height}`}</dd>
        <dt>{text.camera}</dt>
        <dd>{camera ?? text.notKnown}</dd>
        <dt>{text.printSize}</dt>
        <dd>{`${printed.join(' × ')} ${units}`}</dd>
        <dt>{text.rating}</dt>
        <dd>
          {text.stars(photo.rating)}
          {photo.favorite && `, ${text.favorite}`}
        </dd>
        <dt>{text.usedOn}</dt>
        <dd className="large-pages">
          {pages.length
            ? pages.map((page) => (
                <Button key={page.id} kind="quiet" onClick={() => onShowPage(page.id)}>
                  {page.name}
                </Button>
              ))
            : text.notUsed}
        </dd>
      </dl>
    </Dialog>
  )
}
