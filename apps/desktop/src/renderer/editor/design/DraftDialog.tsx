import { type Book, pageLimits } from '@photobook/core'
import {
  type DraftChoices,
  type DraftPlan,
  notInBook,
  photosToSort,
  planDraft,
  themes,
} from '@photobook/layouts'
import { useDeferredValue, useMemo, useState } from 'react'
import { AiSettings } from '../../ai/AiSettings.tsx'
import { RunEnding, RunProgress } from '../../ai/RunProgress.tsx'
import { useBook } from '../../book/BookContext.ts'
import { GoogleNotice } from '../../google/GoogleBar.tsx'
import { words as googleWords } from '../../google/words.ts'
import { Banner } from '../../ui/Banner.tsx'
import { Button } from '../../ui/Button.tsx'
import { Dialog } from '../../ui/Dialog.tsx'
import { EmptyState } from '../../ui/EmptyState.tsx'
import { Progress } from '../../ui/Progress.tsx'
import { Select } from '../../ui/Select.tsx'
import { Slider } from '../../ui/Slider.tsx'
import { Switch } from '../../ui/Switch.tsx'
import { BestPhotos } from './BestPhotos.tsx'
import { hasPages, photosChosen, unlocked } from './drafting.ts'
import { text } from './draft-text.ts'
import { PerPage } from './PerPage.tsx'
import { PickStep } from './PickStep.tsx'
import { useSavedThemes } from './saved.ts'
import type { Scoring } from './scoring.ts'
import { ThemeCards } from './ThemeCards.tsx'
import { usePick } from './usePick.ts'

export type Place = 'book' | 'after' | DraftChoices['into']
type Props = {
  book: Book
  choices: DraftChoices
  place: Place
  page: number | null
  problem: string | null
  isDrafting: boolean
  scoring: Scoring
  onChange: (values: Partial<DraftChoices>) => void
  onPlace: (place: Place) => void
  onStart: (picked: DraftChoices['picked']) => void
  onClose: () => void
}
type Source = 'all' | 'favorites' | 'selection' | `album ${string}`

const pairs = <T extends string>(names: Record<T, string>) => Object.entries(names) as [T, string][]

function photosFrom(book: Book, source: Source, selection: string[] | null): string[] | null {
  if (source === 'all') return null
  if (source === 'selection') return selection
  if (source === 'favorites') {
    return Object.values(book.photos).flatMap(({ id, favorite }) => (favorite ? [id] : []))
  }
  return book.albums.find(({ id }) => id === source.slice(6))?.photoIds ?? []
}

function PlanLine({ plan, place, from }: { plan: DraftPlan; place: Place; from: string }) {
  const { photos, chapters, pages, leftOut, words } = plan
  const missing = notInBook(leftOut)
  const kept = leftOut.length - missing.length
  const reasons = [...Map.groupBy(missing, ({ reason }) => reason)]
  const isReplacing = place === 'replace' || place === 'after'
  return (
    <div className="draft-plan" role="status">
      <strong>{photos ? text.plan(photos, chapters, pages) : text.nothing}</strong>
      <span>{from}</span>
      {missing.length > 0 && (
        <span>
          {text.leftOut(missing.length)}:{' '}
          {reasons
            .map(([reason, items]) => `${text.reasons[reason].toLowerCase()} (${items.length})`)
            .join(', ')}
        </span>
      )}
      {kept > 0 && <span>{`${text.reasons.alreadyUsed} (${kept})`}</span>}
      {isReplacing && words.length > 0 && <span>{text.textsRemoved(words.length)}</span>}
    </div>
  )
}

export function DraftDialog(props: Props) {
  const { book, choices, place, page, problem, isDrafting, scoring, onChange, onPlace } = props
  const { sessionId, importer, google, analysis, selection } = useBook()
  const [chosen] = useState(() => photosChosen(book, selection.current))
  const [source, setSource] = useState<Source>(choices.photoIds ? 'selection' : 'all')
  const [isSettingUp, setSettingUp] = useState(false)
  const saved = useSavedThemes()
  const total = Object.keys(book.photos).length
  const { least, most } = pageLimits(book.spec)
  const { progress } = importer
  const { photos, pages, albums, spec, stories, cover, chapters, notes } = book
  const base = useMemo(() => {
    const now = { ...book, photos, pages, albums, spec, stories, cover, chapters, notes }
    return place === 'book' ? unlocked(now) : now
  }, [book, photos, pages, albums, spec, stories, cover, chapters, notes, place])
  const candidates = useMemo(() => photosToSort(base, choices), [base, choices])
  const pick = usePick(sessionId, candidates, scoring)
  const { best, isPicking, run } = pick
  const pickedIds = pick.picked.map(({ photo }) => photo.id).join('\n')
  const picked = useMemo(
    () => (best === 'all' ? null : pickedIds.split('\n').filter(Boolean)),
    [best, pickedIds],
  )
  const wanted = useDeferredValue(useMemo(() => ({ ...choices, picked }), [choices, picked]))
  const plan = useMemo(() => planDraft(base, wanted), [base, wanted])
  const album = albums.find(({ id }) => source === `album ${id}`)
  const from =
    source === 'selection'
      ? text.from.selection(chosen?.length ?? 0)
      : album
        ? text.from.album(album.name)
        : text.from[source === 'favorites' ? 'favorites' : 'all']
  const isFull = place === 'end' && book.pages.length >= most
  const looking = analysis.progress
  const working = progress
    ? { label: text.adding, ...progress }
    : looking && { label: text.looking(looking.done, looking.total), ...looking }
  const canSort = !working && !isDrafting && plan.photos > 0 && !isFull

  function close(): void {
    if (run?.request.task.kind === 'pick') void window.ai.cancel(sessionId)
    props.onClose()
  }

  const add = (
    <>
      <Button
        kind={total ? 'plain' : 'primary'}
        disabled={progress !== null}
        onClick={() => void importer.choose('files')}
      >
        {total ? text.addMore : text.addPhotos}
      </Button>
      <Button
        disabled={progress !== null || google.stage !== null}
        onClick={() => void google.add()}
      >
        {googleWords.add}
      </Button>
      <Button disabled={progress !== null} onClick={() => void importer.choose('folder')}>
        {text.addFolder}
      </Button>
    </>
  )
  const sort = (
    <Button
      kind="primary"
      disabled={!canSort || run !== null}
      onClick={() => props.onStart(picked)}
    >
      {isDrafting ? text.drafting : text.start}
    </Button>
  )
  const places = pairs(text.places).filter(([key]) => key !== 'after' || page !== null)

  const setUp = isSettingUp && (
    <Dialog
      title={pick.words.settingsTitle}
      onClose={() => setSettingUp(false)}
      actions={<Button onClick={() => setSettingUp(false)}>{text.close}</Button>}
    >
      <AiSettings />
    </Dialog>
  )

  if (isPicking) {
    return (
      <>
        <Dialog
          key="picks"
          wide
          title={text.picksTitle}
          message={text.picksHelp}
          onClose={close}
          actions={
            <>
              {!run && <PlanLine plan={plan} place={place} from={from} />}
              <Button disabled={run !== null || isDrafting} onClick={pick.back}>
                {text.back}
              </Button>
              {sort}
            </>
          }
        >
          {run ? (
            <RunProgress run={run} words={pick.words} sessionId={sessionId} />
          ) : (
            <>
              {pick.ended && (
                <RunEnding
                  ending={pick.ended.ending}
                  suggestions={pick.ended.suggestions}
                  words={pick.words}
                  after={text.restHere}
                  onSetUp={() => setSettingUp(true)}
                />
              )}
              <PickStep
                sessionId={sessionId}
                picked={pick.picked}
                left={pick.left}
                onMove={pick.move}
              />
            </>
          )}
          {problem && <p role="alert">{problem}</p>}
        </Dialog>
        {setUp}
      </>
    )
  }

  return (
    <>
      <Dialog
        key="choices"
        wide
        title={text.title}
        message={text.help}
        onClose={close}
        actions={
          <>
            {total > 0 && <PlanLine plan={plan} place={place} from={from} />}
            <Button onClick={close}>{text.cancel}</Button>
            {total > 0 &&
              (best === 'all' ? (
                sort
              ) : (
                <Button kind="primary" disabled={!canSort || !pick.canStart} onClick={pick.start}>
                  {text.pick}
                </Button>
              ))}
          </>
        }
      >
        <GoogleNotice google={google} as={Banner} />
        {total === 0 && !progress ? (
          <EmptyState message={text.noPhotos}>{add}</EmptyState>
        ) : (
          <>
            {working && (
              <div className="draft-working" role="status">
                <span>{working.label}</span>
                <Progress label={working.label} done={working.done} total={working.total} />
              </div>
            )}
            <h3>{text.perPage}</h3>
            <PerPage
              value={choices.perPage}
              trim={spec.trim}
              onChange={(perPage) => onChange({ perPage })}
            />
            <h3>{text.best}</h3>
            <BestPhotos
              pick={pick}
              skipPoor={choices.skipPoor}
              onSetUp={() => setSettingUp(true)}
            />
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
            {hasPages(book) && (
              <fieldset className="draft-places">
                <legend>{text.into}</legend>
                {places.map(([key, name]) => (
                  <label key={key}>
                    <input
                      type="radio"
                      name="draft-place"
                      checked={place === key}
                      onChange={() => onPlace(key)}
                    />
                    {key === 'after' && page !== null ? text.againFrom(page) : name}
                  </label>
                ))}
                {(place === 'replace' || place === 'after') && (
                  <p className="hint">{text.replaceHelp}</p>
                )}
                {isFull && <p className="hint">{text.tooShort}</p>}
              </fieldset>
            )}
            <details className="sort-more">
              <summary>{text.moreChoices}</summary>
              <div className="sort-group">
                <div className="draft-photos">
                  <Select
                    label={text.photos}
                    value={source}
                    options={[
                      ['all', text.allPhotos],
                      ...(chosen ? [['selection', text.selection(chosen.length)] as const] : []),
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
                <div className="draft-choices">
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
                  {best === 'all' && (
                    <Switch
                      label={text.skipPoor}
                      checked={choices.skipPoor}
                      onChange={(skipPoor) => onChange({ skipPoor })}
                    />
                  )}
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
              </div>
            </details>
            {problem && <p role="alert">{problem}</p>}
          </>
        )}
      </Dialog>
      {setUp}
      {pick.dialog}
    </>
  )
}
