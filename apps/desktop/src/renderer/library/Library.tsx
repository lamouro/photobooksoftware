import {
  ArrowDownNarrowWide,
  ArrowUpNarrowWide,
  EyeOff,
  Folder,
  FolderPlus,
  Heart,
  ImageDown,
  ImagePlus,
  Images,
  ListFilter,
  Maximize2,
  Minimize2,
  Smartphone,
  Trash2,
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
import { EmptyState } from '../ui/EmptyState.tsx'
import { Field } from '../ui/Field.tsx'
import { IconButton } from '../ui/IconButton.tsx'
import { Menu } from '../ui/Menu.tsx'
import { Select } from '../ui/Select.tsx'
import { addToAlbum, Albums } from './Albums.tsx'
import { dragPhotos } from './dragging.ts'
import { FilterPanel } from './FilterPanel.tsx'
import { LargePreview } from './LargePreview.tsx'
import './Library.css'
import { type GridHandle, PhotoGrid } from './PhotoGrid.tsx'
import { everything, filterCount, selectPhotos, type Sort, usesOf } from './select.ts'

type Props = {
  editor: Editor
  onShowPage: (pageId: Id) => void
  onPlace: (photoIds: Id[]) => void
  suggested?: ReadonlySet<Id> | null
}

const none: ReadonlySet<Id> = new Set()

export function Library({ editor, suggested = null, onShowPage, onPlace }: Props) {
  const { readOnly, importer, google, sources, selection } = useBook()
  const { book } = useSyncExternalStore(editor.subscribe, editor.state).history
  const { photos, albums, pages, cover, insideCovers } = book
  const [filters, setFilters] = useState(everything)
  const [applied, setApplied] = useState<ReadonlySet<Id> | null>(null)
  const [sort, setSort] = useState<Sort>({ by: 'taken', descending: false })
  const [filtering, setFiltering] = useState(false)
  const [full, setFull] = useState(false)
  const [onPhone, setOnPhone] = useState(false)
  const [selected, setSelected] = useState(none)
  const [active, setActive] = useState<Id | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [removing, setRemoving] = useState<Id[] | null>(null)
  const [deciding, setDeciding] = useState(false)
  const [note, setNote] = useState<string | null>(null)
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
  const latest = useRef({ shown, selected: chosenIds, active, uses })
  latest.current = { shown, selected: chosenIds, active, uses }
  selection.current = chosenIds

  const pageName = (pageId: Id) => {
    const index = pages.findIndex(({ id }) => id === pageId)
    if (index >= 0) return text.onPage(index + 1)
    return pageId === cover.id ? text.cover : text.insideCover
  }

  const pick = useCallback((id: Id, { shiftKey, ctrlKey }: MouseEvent | KeyboardEvent) => {
    const now = latest.current
    const from = now.shown.findIndex((photo) => photo.id === now.active)
    const to = now.shown.findIndex((photo) => photo.id === id)
    if (shiftKey && from >= 0) {
      const range = now.shown.slice(Math.min(from, to), Math.max(from, to) + 1)
      setSelected(new Set([...now.selected, ...range.map((photo) => photo.id)]))
    } else if (ctrlKey) {
      const next = new Set(now.selected)
      if (!next.delete(id)) next.add(id)
      setSelected(next)
    } else setSelected(new Set([id]))
    setActive(id)
  }, [])

  const open = useCallback((id: Id) => {
    setActive(id)
    setPreviewing(true)
  }, [])

  const drag = useCallback((id: Id, event: DragEvent) => {
    const now = latest.current
    dragPhotos(event, now.selected.has(id) ? [...now.selected] : [id])
  }, [])

  const showUse = useCallback(
    (id: Id) => {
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
    if (event) pick(photo.id, { ...event, ctrlKey: false })
    else setActive(photo.id)
    grid.current?.reveal(target)
  }

  function press(event: KeyboardEvent): void {
    const columns = grid.current?.columns ?? 1
    const targets: Record<string, number> = {
      ArrowLeft: at - 1,
      ArrowRight: at + 1,
      ArrowUp: at - columns,
      ArrowDown: at < 0 ? 0 : at + columns,
      Home: 0,
      End: shown.length - 1,
    }
    const target = targets[event.key]
    const list = chosen.length ? chosen : current ? [current] : []
    if (target !== undefined) moveTo(target, event)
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

  const toolbar = (
    <div className="library-bar">
      <IconButton
        icon={ImagePlus}
        label={text.addPhotos}
        disabled={readOnly}
        onClick={() => void importer.choose('files')}
      />
      <IconButton
        icon={FolderPlus}
        label={text.addFolder}
        disabled={readOnly}
        onClick={() => void importer.choose('folder')}
      />
      <IconButton
        icon={Images}
        label={words.add}
        disabled={readOnly || google.stage !== null}
        onClick={() => void google.add()}
      />
      <IconButton
        icon={Smartphone}
        label={phoneWords.add}
        disabled={readOnly}
        onClick={() => setOnPhone(true)}
      />
      <span className="library-end">
        <IconButton
          icon={ListFilter}
          label={filtersOn ? text.filtersOn(filtersOn) : text.filter}
          aria-expanded={filtering}
          aria-pressed={filtersOn > 0}
          onClick={() => setFiltering(!filtering)}
        />
        <IconButton
          icon={full ? Minimize2 : Maximize2}
          label={full ? text.shrink : text.expand}
          onClick={() => setFull(!full)}
        />
      </span>
    </div>
  )

  return (
    <section className={full ? 'library library-full' : 'library'} aria-label={text.photos}>
      {toolbar}
      {total === 0 ? (
        <EmptyState message={text.noPhotos}>
          <Button kind="primary" disabled={readOnly} onClick={() => void importer.choose('files')}>
            {text.addPhotos}
          </Button>
          <Button disabled={readOnly} onClick={() => void importer.choose('folder')}>
            {text.addFolder}
          </Button>
          <Button disabled={readOnly || google.stage !== null} onClick={() => void google.add()}>
            {words.add}
          </Button>
          <Button disabled={readOnly} onClick={() => setOnPhone(true)}>
            {phoneWords.add}
          </Button>
        </EmptyState>
      ) : (
        <>
          <Albums
            albums={albums}
            total={total}
            chosen={filters.albumId}
            readOnly={readOnly}
            editor={editor}
            onChoose={(albumId) => setFilters((old) => ({ ...old, albumId }))}
          />
          <div className="library-bar library-find">
            <Field
              label={text.search}
              placeholder={text.search}
              title={text.searchHint}
              type="search"
              value={filters.search}
              onChange={({ target }) => setFilters((old) => ({ ...old, search: target.value }))}
            />
            <Select
              label={text.sortBy}
              value={sort.by}
              options={Object.entries(text.sorts) as [Sort['by'], string][]}
              onChange={(by) => setSort({ ...sort, by })}
            />
            <IconButton
              icon={sort.descending ? ArrowDownNarrowWide : ArrowUpNarrowWide}
              label={sort.descending ? text.descending : text.ascending}
              onClick={() => setSort({ ...sort, descending: !sort.descending })}
            />
          </div>
          {filtering && (
            <FilterPanel
              filters={filters}
              analyzed={analyzed}
              onChange={(changes) => setFilters((old) => ({ ...old, ...changes }))}
            />
          )}
          {shown.length ? (
            <PhotoGrid
              handle={grid}
              photos={shown}
              uses={uses}
              selected={selected}
              active={active}
              onKeyDown={press}
              onPick={pick}
              onOpen={open}
              onDrag={drag}
              onShowUse={showUse}
            />
          ) : (
            <EmptyState message={text.noMatches}>
              <Button onClick={() => setFilters({ ...everything, albumId: filters.albumId })}>
                {text.clearFilters}
              </Button>
            </EmptyState>
          )}
        </>
      )}
      {chosen.length > 0 && !readOnly && (
        <div className="library-bar library-chosen">
          <span>{text.selected(chosen.length)}</span>
          <IconButton
            icon={ImageDown}
            label={text.placeOnPage}
            onClick={() => onPlace(chosen.map(({ id }) => id))}
          />
          <IconButton
            icon={Heart}
            label={text.favorite}
            aria-pressed={chosen.every(({ favorite }) => favorite)}
            onClick={() => flip(chosen, 'favorite', text.favorite)}
          />
          <IconButton
            icon={EyeOff}
            label={text.hide}
            onClick={() => flip(chosen, 'hidden', text.hide)}
          />
          {(albumItems.length > 0 || inAlbum) && (
            <Menu
              icon={Folder}
              label={text.addToAlbum}
              items={[
                ...albumItems,
                ...(inAlbum ? [{ name: text.removeFromAlbum, onChoose: removeFromAlbum }] : []),
              ]}
            />
          )}
          <IconButton icon={Trash2} label={text.removePhotos} onClick={() => askToRemove(chosen)} />
        </div>
      )}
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
      {changedPhoto && !readOnly && (
        <Banner kind="warn" message={text.changedPhotos(sources.changed.size)}>
          <Button onClick={() => setDeciding(true)}>{text.decide}</Button>
        </Banner>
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
