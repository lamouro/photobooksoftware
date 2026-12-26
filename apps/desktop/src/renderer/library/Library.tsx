import {
  ArrowDownUp,
  Ellipsis,
  EyeOff,
  FolderPlus,
  Heart,
  ImageDown,
  Images,
  ListFilter,
  Maximize2,
  Minimize2,
  Plus,
  Trash2,
  ZoomIn,
} from 'lucide-react'
import {
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  useCallback,
  useDeferredValue,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { allPages, type Editor, type Id, type Photo } from '@photobook/core'
import { useBook } from '../book/BookContext.ts'
import { words } from '../google/words.ts'
import { PhoneDialog } from '../phone/PhoneDialog.tsx'
import { words as phoneWords } from '../phone/words.ts'
import { text } from '../text.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Field } from '../ui/Field.tsx'
import { Flyout } from '../ui/Flyout.tsx'
import { IconButton } from '../ui/IconButton.tsx'
import { Menu } from '../ui/Menu.tsx'
import { Select } from '../ui/Select.tsx'
import { addToAlbum, Albums } from './Albums.tsx'
import { dragPhotos } from './dragging.ts'
import { FilterPanel } from './FilterPanel.tsx'
import { LargePreview } from './LargePreview.tsx'
import './Library.css'
import { type GridHandle, PhotoGrid } from './PhotoGrid.tsx'
import { everything, filterCount, type Filters, selectPhotos, type Sort, usesOf } from './select.ts'

type PickEvent = Pick<MouseEvent, 'shiftKey' | 'ctrlKey' | 'detail'>
type Props = {
  editor: Editor
  onShowPage: (pageId: Id) => void
  onPlace: (photoIds: Id[]) => void
  suggested?: ReadonlySet<Id> | null
}

const none: ReadonlySet<Id> = new Set()
const quickFilters = ['all', 'unused', 'best'] as const

export function Library({ editor, suggested = null, onShowPage, onPlace }: Props) {
  const { readOnly, importer, google, sources, selection } = useBook()
  const { book } = useSyncExternalStore(editor.subscribe, editor.state).history
  const { photos, albums, pages, cover, insideCovers } = book
  const [filters, setFilters] = useState(everything)
  const [applied, setApplied] = useState<ReadonlySet<Id> | null>(null)
  const [sort, setSort] = useState<Sort>({ by: 'taken', descending: false })
  const [full, setFull] = useState(false)
  const [onPhone, setOnPhone] = useState(false)
  const [selected, setSelected] = useState(none)
  const [active, setActive] = useState<Id | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [removing, setRemoving] = useState<Id[] | null>(null)
  const [deciding, setDeciding] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const justPlaced = useRef<{ id: Id; step: number } | null>(null)
  const shownUse = useRef<{ id: Id; index: number } | null>(null)

  if (suggested !== applied) {
    setApplied(suggested)
    setFilters({ ...everything, suggested })
  }

  const uses = useMemo(
    () => usesOf({ pages, cover, insideCovers } as typeof book),
    [pages, cover, insideCovers],
  )
  const wanted = useDeferredValue(filters)
  const shown = useMemo(
    () => selectPhotos({ photos, albums } as typeof book, uses, wanted, sort),
    [photos, albums, uses, wanted, sort],
  )
  const analyzed = useMemo(() => Object.values(photos).some(({ analysis }) => analysis), [photos])
  const grid = useRef<GridHandle>(null)
  const total = Object.keys(photos).length
  const filtersOn = filterCount(filters)
  const chosen = useMemo(() => shown.filter(({ id }) => selected.has(id)), [shown, selected])
  const chosenIds = useMemo(() => new Set(chosen.map(({ id }) => id)), [chosen])
  const at = shown.findIndex(({ id }) => id === active)
  const lastAt = useRef(0)
  if (at >= 0) lastAt.current = at
  else if (previewing) {
    const next = shown[Math.min(lastAt.current, shown.length - 1)]
    if (next) setActive(next.id)
    else setPreviewing(false)
  }
  const current = shown[at]
  const [changedId] = sources.changed
  const changedPhoto = changedId && photos[changedId]
  const canDecide = Boolean(changedPhoto) && !readOnly
  const facts = { shown, selected: chosenIds, active, uses, onPlace, canPlace: !readOnly && !full }
  const latest = useRef(facts)
  latest.current = facts
  selection.current = chosenIds

  const pageName = (pageId: Id) => {
    const index = pages.findIndex(({ id }) => id === pageId)
    if (index >= 0) return text.onPage(index + 1)
    return pageId === cover.id ? text.cover : text.insideCover
  }

  const pick = useCallback(
    (id: Id, { shiftKey, ctrlKey, detail }: PickEvent) => {
      const now = latest.current
      if (detail < 2) justPlaced.current = null
      const from = now.shown.findIndex((photo) => photo.id === now.active)
      const to = now.shown.findIndex((photo) => photo.id === id)
      if (shiftKey && from >= 0) {
        const range = now.shown.slice(Math.min(from, to), Math.max(from, to) + 1)
        setSelected(new Set([...now.selected, ...range.map((photo) => photo.id)]))
      } else if (ctrlKey) {
        const next = new Set(now.selected)
        if (!next.delete(id)) next.add(id)
        setSelected(next)
      } else {
        setSelected(new Set([id]))
        if (now.canPlace && detail === 1) {
          const step = editor.state().history.position
          now.onPlace([id])
          if (editor.state().history.position > step) justPlaced.current = { id, step }
        }
      }
      setActive(id)
    },
    [editor],
  )

  const open = useCallback((id: Id) => {
    setActive(id)
    setPreviewing(true)
  }, [])

  const enlarge = useCallback(
    (id: Id) => {
      const placed = justPlaced.current
      justPlaced.current = null
      if (placed && editor.state().history.position === placed.step + 1) editor.jump(placed.step)
      open(placed?.id ?? id)
    },
    [editor, open],
  )

  const drag = useCallback((id: Id, event: DragEvent) => {
    const now = latest.current
    dragPhotos(event, now.selected.has(id) ? [...now.selected] : [id])
  }, [])

  const showUse = useCallback(
    (id: Id) => {
      justPlaced.current = null
      const places = latest.current.uses.get(id) ?? []
      const last = shownUse.current?.id === id ? shownUse.current.index : -1
      const index = (last + 1) % places.length
      shownUse.current = { id, index }
      const pageId = places[index]
      if (pageId) onShowPage(pageId)
    },
    [onShowPage],
  )

  function change(list: Photo[], values: Partial<Photo>, name?: string): void {
    if (readOnly || !list.length) return
    editor.edit(
      [{ type: 'putPhotos', photos: list.map((photo) => ({ ...photo, ...values })) }],
      name ? { name } : {},
    )
  }

  function askToRemove(list: Photo[]): void {
    if (readOnly || !list.length) return
    const ids = list.map(({ id }) => id)
    if (ids.some((id) => uses.has(id))) setRemoving(ids)
    else remove(ids)
  }

  function remove(ids: Id[]): void {
    editor.edit([{ type: 'deletePhotos', photoIds: ids }])
    setRemoving(null)
    setSelected(none)
  }

  const flip = (list: Photo[], key: 'favorite' | 'hidden', name: string) =>
    change(list, { [key]: !list.every((photo) => photo[key]) }, name)

  function mark(event: KeyboardEvent, list: Photo[]): boolean {
    if (event.ctrlKey || event.altKey || event.metaKey) return false
    const key = event.key.toLowerCase()
    if (/^[0-5]$/.test(key)) change(list, { rating: Number(key) }, text.rating)
    else if (key === 'f') flip(list, 'favorite', text.favorite)
    else if (key === 'x') flip(list, 'hidden', text.hide)
    else return false
    return true
  }

  function moveTo(index: number, event?: KeyboardEvent): void {
    const target = Math.max(0, Math.min(index, shown.length - 1))
    const photo = shown[target]
    if (!photo) return
    if (event) pick(photo.id, { shiftKey: event.shiftKey, ctrlKey: false, detail: 0 })
    else setActive(photo.id)
    grid.current?.reveal(target)
  }

  function press(event: KeyboardEvent): void {
    const beside = (step: number) => grid.current?.besides(at, step) ?? 0
    const targets: Record<string, number> = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      ArrowUp: beside(-1),
      ArrowDown: beside(1),
      Home: 0,
      End: shown.length - 1,
    }
    const target = targets[event.key]
    const list = chosen.length ? chosen : current ? [current] : []
    if (target !== undefined) moveTo(target, event)
    else if (event.key === 'Enter' && list.length && !readOnly) onPlace(list.map(({ id }) => id))
    else if (event.key === ' ') setPreviewing(Boolean(current))
    else if (event.key === 'Delete') askToRemove(list)
    else if (event.key === 'a' && event.ctrlKey) setSelected(new Set(shown.map(({ id }) => id)))
    else if (event.key === 'Escape') setSelected(none)
    else if (!mark(event, list)) return
    event.preventDefault()
  }

  const decided = () => setDeciding(sources.changed.size > 1)

  async function find(): Promise<void> {
    const result = await sources.find()
    if (result) setNote(text.foundPhotos(result.found, result.wanted))
  }

  const albumItems = albums.map(({ id, name }) => ({
    name,
    onChoose: () =>
      addToAlbum(
        editor,
        id,
        chosen.map((photo) => photo.id),
      ),
  }))
  const inAlbum = albums.find(({ id }) => id === filters.albumId)
  const removeFromAlbum = () => {
    if (!inAlbum) return
    const photoIds = inAlbum.photoIds.filter((id) => !chosenIds.has(id))
    editor.edit([
      {
        type: 'changeBook',
        values: {
          albums: albums.map((album) => (album === inAlbum ? { ...album, photoIds } : album)),
        },
      },
    ])
  }

  const setFilter = (changes: Partial<Filters>) => setFilters((old) => ({ ...old, ...changes }))
  const isEverything = !filtersOn && !filters.search
  const quick = filters.best ? 'best' : filters.use === 'unused' ? 'unused' : isEverything && 'all'

  return (
    <section
      className={full ? 'shelf-row library library-full' : 'shelf-row library'}
      aria-label={text.photos}
    >
      <div className="shelf-lead">
        <div>
          <Button kind="quiet" disabled={readOnly} onClick={() => void importer.choose('files')}>
            <Plus aria-hidden className="icon" />
            {text.addPhotos}
          </Button>
          <IconButton
            icon={Images}
            label={words.add}
            words={words.short}
            disabled={readOnly || google.stage !== null}
            onClick={() => void google.add()}
          />
          <Menu
            icon={Ellipsis}
            label={text.morePhotos}
            disabled={readOnly}
            items={[
              { name: text.addFolder, onChoose: () => void importer.choose('folder') },
              { name: phoneWords.add, onChoose: () => setOnPhone(true) },
            ]}
          />
        </div>
        {total > 0 && (
          <div>
            <div className="choices" role="group" aria-label={text.show}>
              {quickFilters.map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={key === quick}
                  onClick={() =>
                    setFilter(
                      key === 'all'
                        ? { ...everything, albumId: filters.albumId }
                        : { use: key === 'unused' ? 'unused' : 'any', best: key === 'best' },
                    )
                  }
                >
                  {text.quickFilters[key]}
                </button>
              ))}
            </div>
            <Albums
              albums={albums}
              total={total}
              chosen={filters.albumId}
              readOnly={readOnly}
              editor={editor}
              onChoose={(albumId) => setFilter({ albumId })}
            />
            <Flyout icon={ArrowDownUp} label={text.sort}>
              <Select
                label={text.sortBy}
                value={sort.by}
                options={Object.entries(text.sorts) as [Sort['by'], string][]}
                onChange={(by) => setSort({ ...sort, by })}
              />
              <Select
                label={text.order}
                value={sort.descending ? 'descending' : 'ascending'}
                options={Object.entries(text.orders) as ['ascending' | 'descending', string][]}
                onChange={(order) => setSort({ ...sort, descending: order === 'descending' })}
              />
            </Flyout>
            <Flyout
              icon={ListFilter}
              label={filtersOn ? text.filtersOn(filtersOn) : text.filter}
              isOn={filtersOn > 0 || filters.search !== ''}
            >
              <Field
                label={text.search}
                title={text.searchHint}
                type="search"
                value={filters.search}
                onChange={({ target }) => setFilter({ search: target.value })}
              />
              <FilterPanel filters={filters} analyzed={analyzed} onChange={setFilter} />
            </Flyout>
            <IconButton
              icon={full ? Minimize2 : Maximize2}
              label={full ? text.shrink : text.expand}
              onClick={() => setFull(!full)}
            />
          </div>
        )}
      </div>
      {total === 0 ? (
        <p className="hint shelf-hint">{text.noPhotos}</p>
      ) : shown.length ? (
        <PhotoGrid
          handle={grid}
          photos={shown}
          isLarge={full}
          uses={uses}
          selected={selected}
          active={active}
          onKeyDown={press}
          onPick={pick}
          onOpen={enlarge}
          onDrag={drag}
          onShowUse={showUse}
        />
      ) : (
        <div className="shelf-hint">
          <p className="hint">{text.noMatches}</p>
          <Button onClick={() => setFilters({ ...everything, albumId: filters.albumId })}>
            {text.clearFilters}
          </Button>
        </div>
      )}
      {(sources.missing.size > 0 || sources.unchecked.size > 0 || note || canDecide) && (
        <div className="photo-notes">
          {sources.missing.size > 0 && (
            <Banner kind="warn" message={text.missingSources(sources.missing.size)}>
              {!readOnly && <Button onClick={() => void find()}>{text.findPhotos}</Button>}
            </Banner>
          )}
          {sources.unchecked.size > 0 && (
            <Banner kind="info" message={text.uncheckedSources(sources.unchecked.size)}>
              {!readOnly && <Button onClick={() => void find()}>{text.lookForPhotos}</Button>}
            </Banner>
          )}
          {note && (
            <Banner kind="info" message={note}>
              <Button onClick={() => setNote(null)}>{text.gotIt}</Button>
            </Banner>
          )}
          {canDecide && (
            <Banner kind="warn" message={text.changedPhotos(sources.changed.size)}>
              <Button onClick={() => setDeciding(true)}>{text.decide}</Button>
            </Banner>
          )}
        </div>
      )}
      {chosen.length > 0 && !readOnly && (
        <div className="photo-actions" role="group" aria-label={text.forChosen}>
          <span>{text.selected(chosen.length)}</span>
          <IconButton
            icon={ImageDown}
            label={text.placeOnPage}
            words={text.placeWord}
            onClick={() => onPlace(chosen.map(({ id }) => id))}
          />
          <IconButton
            icon={Heart}
            label={text.favorite}
            aria-pressed={chosen.every(({ favorite }) => favorite)}
            onClick={() => flip(chosen, 'favorite', text.favorite)}
          />
          {(albumItems.length > 0 || inAlbum) && (
            <Menu
              icon={FolderPlus}
              label={text.addToAlbum}
              items={[
                ...albumItems,
                ...(inAlbum ? [{ name: text.removeFromAlbum, onChoose: removeFromAlbum }] : []),
              ]}
            />
          )}
          <IconButton
            icon={ZoomIn}
            label={text.largeView}
            onClick={() => open((current ?? chosen[0]!).id)}
          />
          <IconButton
            icon={EyeOff}
            label={text.hide}
            onClick={() => flip(chosen, 'hidden', text.hide)}
          />
          <IconButton icon={Trash2} label={text.removePhotos} onClick={() => askToRemove(chosen)} />
        </div>
      )}
      {onPhone && <PhoneDialog onClose={() => setOnPhone(false)} />}
      {previewing && current && (
        <LargePreview
          photo={current}
          pages={[...new Set(uses.get(current.id))].map((id) => ({ id, name: pageName(id) }))}
          onStep={(step) => moveTo(at + step)}
          onKey={(event) => mark(event, [current])}
          onShowPage={(pageId) => {
            setPreviewing(false)
            setFull(false)
            onShowPage(pageId)
          }}
          onClose={() => {
            setPreviewing(false)
            grid.current?.focus()
          }}
        />
      )}
      {removing && (
        <Dialog
          title={text.removeUsedTitle(removing.length)}
          message={text.removeUsedMessage(
            allPages(book)
              .filter((page) => removing.some((id) => uses.get(id)?.includes(page.id)))
              .map(({ id }) => pageName(id)),
          )}
          onClose={() => setRemoving(null)}
          actions={
            <>
              <Button onClick={() => setRemoving(null)}>{text.keep}</Button>
              <Button kind="primary" onClick={() => remove(removing)}>
                {text.remove}
              </Button>
            </>
          }
        />
      )}
      {deciding && changedPhoto && (
        <Dialog
          title={text.changedTitle}
          message={text.changedMessage(changedPhoto.name)}
          onClose={() => setDeciding(false)}
          actions={
            <>
              <Button
                onClick={() => {
                  decided()
                  sources.keep(changedPhoto.id)
                }}
              >
                {text.keepOld}
              </Button>
              <Button
                kind="primary"
                onClick={() =>
                  void sources.update(changedPhoto.id).then((isUpdated) => {
                    if (isUpdated) {
                      decided()
                      return
                    }
                    setDeciding(false)
                    setNote(text.notUpdated)
                  })
                }
              >
                {text.useNew}
              </Button>
            </>
          }
        />
      )}
    </section>
  )
}
