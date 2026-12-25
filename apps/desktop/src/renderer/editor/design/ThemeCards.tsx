import type { Book, BookSpec, Id, Photo, Theme } from '@photobook/core'
import { type DragEvent, useId, useMemo, useState } from 'react'
import { ScenePicture } from '../pages/ScenePicture.tsx'
import './design.css'
import { bestPhotos, sampleBook, themeScene } from './theme-scene.ts'

const idsOf = (photos: Photo[]) => photos.map(({ id }) => id).join()

type CardProps = {
  sample: Book
  theme: Theme
  sessionId: Id
  group: string
  isChosen: boolean
  onChoose: () => void
  onDrag: ((event: DragEvent) => void) | undefined
}

function ThemeCard({ sample, theme, sessionId, group, isChosen, onChoose, onDrag }: CardProps) {
  const make = useMemo(() => () => themeScene(sample, theme), [sample, theme])
  const { width, height } = sample.spec.trim
  return (
    <label className="design-card">
      <input
        type="radio"
        name={group}
        checked={isChosen}
        draggable={Boolean(onDrag)}
        onDragStart={onDrag}
        onClick={onChoose}
        onChange={() => {}}
      />
      <ScenePicture make={make} sessionId={sessionId} shape={(2 * width) / height} />
      <span>{theme.name}</span>
    </label>
  )
}

type Props = {
  label: string
  spec: BookSpec
  photos: Book['photos']
  sessionId: Id
  themes: Theme[]
  chosen: Id | null
  onChoose: (theme: Theme) => void
  onDrag?: (event: DragEvent, theme: Theme) => void
}

export function ThemeCards(props: Props) {
  const { label, spec, photos, sessionId, themes, chosen, onChoose, onDrag } = props
  const best = useMemo(() => bestPhotos(photos), [photos])
  const [shown, setShown] = useState(best)
  if (idsOf(shown) !== idsOf(best)) setShown(best)
  const sample = useMemo(() => sampleBook(spec, shown), [spec, shown])
  const group = useId()
  return (
    <div className="design-cards theme-cards" role="radiogroup" aria-label={label}>
      {themes.map((theme) => (
        <ThemeCard
          key={theme.id}
          sample={sample}
          theme={theme}
          sessionId={sessionId}
          group={group}
          isChosen={theme.id === chosen}
          onChoose={() => onChoose(theme)}
          onDrag={onDrag && ((event) => onDrag(event, theme))}
        />
      ))}
    </div>
  )
}
