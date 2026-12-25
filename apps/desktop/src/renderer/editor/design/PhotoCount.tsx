import { changePhotoCount, photoCount, photoSlots, tryAnother } from '@photobook/layouts'
import { ChevronDown, RefreshCw } from 'lucide-react'
import { IconButton } from '../../ui/IconButton.tsx'
import { Menu } from '../../ui/Menu.tsx'
import type { Desk } from './desk.ts'
import './design.css'
import { allLayouts } from './saved.ts'
import { pageName } from '../text.ts'
import { text } from './text.ts'

const counts = [1, 2, 3, 4, 5, 6]

export function PhotoCount({ desk }: { desk: Desk }) {
  const { book, page, readOnly, commit } = desk
  if (page.kind === 'cover') return null
  const layouts = allLayouts(book)
  const now = photoCount(book, page)
  const disabled = readOnly || page.locked
  const label = text.photoCount(pageName(page))
  const isOne = counts.includes(now)
  const others = new Set(
    layouts.filter(({ kind }) => kind === 'page').map((layout) => photoSlots(layout).length),
  )
  const more = [...others].filter((count) => count > counts.length).toSorted((a, b) => a - b)
  const change = (count: number) =>
    commit(changePhotoCount(book, page.id, count, layouts), text.steps.photoCount(count))
  return (
    <div className="photo-count" role="group" aria-label={label}>
      <span>{label}</span>
      {counts.map((count) => (
        <button
          key={count}
          type="button"
          aria-label={text.photos(count)}
          aria-pressed={count === now}
          disabled={disabled}
          onClick={() => change(count)}
        >
          {count}
        </button>
      ))}
      {!isOne && now > 0 && <strong>{now}</strong>}
      <Menu
        icon={ChevronDown}
        label={text.morePhotos}
        items={more.map((count) => ({
          name: text.photos(count),
          disabled,
          onChoose: () => change(count),
        }))}
      />
      <IconButton
        icon={RefreshCw}
        label={text.tryAnother}
        words={text.another}
        disabled={disabled || !now}
        onClick={() => commit(tryAnother(book, page.id, layouts), text.steps.tryAnother)}
      />
    </div>
  )
}
