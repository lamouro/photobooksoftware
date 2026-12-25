import { type Book, pageLimits } from '@photobook/core'
import { type DraftChoices, type DraftPlan, planDraft, themes } from '@photobook/layouts'
import { useDeferredValue, useMemo, useState } from 'react'
import { useBook } from '../../book/BookContext.ts'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { EmptyState } from '../../ui/EmptyState.tsx'
import { Progress } from '../../ui/Progress.tsx'
import { Select } from '../../ui/Select.tsx'
import { Slider } from '../../ui/Slider.tsx'
import { Switch } from '../../ui/Switch.tsx'
import { hasPages } from './drafting.ts'
import { text } from './draft-text.ts'
import { useSavedThemes } from './saved.ts'
import { ThemeCards } from './ThemeCards.tsx'

export type Place = 'book' | DraftChoices['into']
type Props = {
  book: Book
  choices: DraftChoices
  place: Place
  problem: string | null
  isDrafting: boolean
  onChange: (values: Partial<DraftChoices>) => void
  onPlace: (place: Place) => void
  onStart: () => void
  onClose: () => void
}
type Source = 'all' | 'favorites' | 'selection' | `album ${string}`

const pairs = <T extends string>(names: Record<T, string>) => Object.entries(names) as [T, string][]

function photosFrom(book: Book, source: Source, selection: string[]): string[] | null {
  if (source === 'all') return null
  if (source === 'selection') return selection
  if (source === 'favorites') {
    return Object.values(book.photos).flatMap(({ id, favorite }) => (favorite ? [id] : []))
  }
  return book.albums.find(({ id }) => id === source.slice(6))?.photoIds ?? []
}

function PlanLine({ plan, place }: { plan: DraftPlan; place: Place }) {
  const { photos, chapters, pages, leftOut, words } = plan
  const reasons = [...Map.groupBy(leftOut, ({ reason }) => reason)]
  return (
    <div className="draft-plan" role="status">
      <strong>{photos ? text.plan(photos, chapters, pages) : text.nothing}</strong>
      {leftOut.length > 0 && (
        <span>
          {text.leftOut(leftOut.length)}:{' '}
          {reasons
            .map(([reason, items]) => `${text.reasons[reason].toLowerCase()} (${items.length})`)
            .join(', ')}
        </span>
      )}
      {place === 'replace' && words.length > 0 && <span>{text.textsRemoved(words.length)}</span>}
    </div>
  )
}

export function DraftDialog(props: Props) {
  const { book, choices, place, problem, isDrafting, onChange, onPlace, onStart, onClose } = props
  const { sessionId, importer, analysis, selection } = useBook()
  const [chosen] = useState(() => [...selection.current].filter((id) => book.photos[id]))
  const [source, setSource] = useState<Source>(choices.photoIds ? 'selection' : 'all')
  const saved = useSavedThemes()
  const total = Object.keys(book.photos).length
  const { least, most } = pageLimits(book.spec)
  const { progress } = importer
  const looking = choices.skipPoor ? analysis.progress : null
  const wanted = useDeferredValue(choices)
  const { photos, pages, albums, spec, stories, cover, chapters, notes } = book
  const plan = useMemo(
    () =>
      planDraft({ ...book, photos, pages, albums, spec, stories, cover, chapters, notes }, wanted),
    [book, photos, pages, albums, spec, stories, cover, chapters, notes, wanted],
  )
  const isFull = place === 'end' && book.pages.length >= most

  const add = (
    <>
      <Button
        kind={total ? 'plain' : 'primary'}
        disabled={progress !== null}
        onClick={() => void importer.choose('files')}
      >
        {total ? text.addMore : text.addPhotos}
      </Button>
      <Button disabled={progress !== null} onClick={() => void importer.choose('folder')}>
        {text.addFolder}
      </Button>
    </>
  )
  const working = progress
    ? { label: text.adding, ...progress }
    : looking && { label: text.looking(looking.done, looking.total), ...looking }

  return (
    <Dialog
      wide
      title={text.title}
      message={text.help}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{text.cancel}</Button>
          {total > 0 && (
            <Button
              kind="primary"
              disabled={Boolean(working) || isDrafting || !plan.photos || isFull}
              onClick={onStart}
            >
              {isDrafting ? text.drafting : text.start}
            </Button>
          )}
        </>
      }
    >
      {total === 0 && !progress ? (
        <EmptyState message={text.noPhotos}>{add}</EmptyState>
      ) : (
        <>
          <div className="draft-photos">
            <Select
              label={text.photos}
              value={source}
              options={[
                ['all', text.allPhotos],
                ...(chosen.length ? [['selection', text.selection(chosen.length)] as const] : []),
                ['favorites', text.favorites],
                ...albums.map(({ id, name }) => [`album ${id}`, text.album(name)] as const),
              ]}
              onChange={(next) => {
                setSource(next)
                onChange({ photoIds: photosFrom(book, next, chosen) })
              }}
            />
            {add}
          </div>
          {hasPages(book) && (
            <fieldset className="draft-places">
              <legend>{text.into}</legend>
              {pairs(text.places).map(([key, name]) => (
                <label key={key}>
                  <input
                    type="radio"
                    name="draft-place"
                    checked={place === key}
                    onChange={() => onPlace(key)}
                  />
                  {name}
                </label>
              ))}
              {place === 'replace' && <p className="hint">{text.replaceHelp}</p>}
              {isFull && <p className="hint">{text.tooShort}</p>}
            </fieldset>
          )}
          <h3>{text.theme}</h3>
          <div className="draft-themes">
            <ThemeCards
              label={text.theme}
              spec={spec}
              photos={photos}
              sessionId={sessionId}
              themes={[
                ...(book.theme && !themes.some(({ id }) => id === book.theme?.id)
                  ? [book.theme]
                  : []),
                ...themes,
                ...saved.filter(({ id }) => id !== book.theme?.id),
              ]}
              chosen={choices.theme?.id ?? null}
              onChoose={(theme) => onChange({ theme })}
            />
          </div>
          <div className="draft-choices">
            <Select
              label={text.density}
              value={choices.density}
              options={pairs(text.densities)}
              onChange={(density) => onChange({ density })}
            />
            <Select
              label={text.order}
              value={choices.order}
              options={pairs(text.orders)}
              onChange={(order) => onChange({ order })}
            />
            <Select
              label={text.chapters}
              value={choices.chapters}
              options={pairs(text.chapterChoices)}
              onChange={(next) => onChange({ chapters: next })}
            />
            <Select
              label={text.captions}
              value={choices.captions}
              options={pairs(text.captionChoices)}
              onChange={(captions) => onChange({ captions })}
            />
          </div>
          <div className="draft-choices">
            <Switch
              label={text.fit}
              checked={choices.pages === null}
              onChange={(isFitted) => onChange({ pages: isFitted ? null : plan.pages })}
            />
            <Switch
              label={text.skipPoor}
              checked={choices.skipPoor}
              onChange={(skipPoor) => onChange({ skipPoor })}
            />
          </div>
          {choices.pages !== null && (
            <Slider
              label={text.pages}
              min={least}
              max={most}
              step={2}
              value={choices.pages}
              show={String}
              onChange={(next) => onChange({ pages: next })}
            />
          )}
          {working && (
            <div className="draft-working" role="status">
              <span>{working.label}</span>
              <Progress label={working.label} done={working.done} total={working.total} />
            </div>
          )}
          <PlanLine plan={plan} place={place} />
          {problem && <p role="alert">{problem}</p>}
        </>
      )}
    </Dialog>
  )
}
