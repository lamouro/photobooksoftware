import {
  addObject,
  align,
  boxOf,
  carryCaptions,
  center,
  changeOnSpread,
  type Clip,
  type Command,
  copyObjects,
  isLinked,
  copyStyle,
  distribute,
  dropPhotos,
  type Editor as BookEditor,
  type EditOptions,
  type FieldName,
  fillWith,
  fitView,
  freePasteStep,
  fullSize,
  type Id,
  matchSize,
  moveObjects,
  newId,
  type NewKind,
  type ObjectChanges,
  panCrop,
  type Photo,
  pasteObjects,
  pasteStep,
  pasteStyle,
  type Point,
  printedBox,
  reorder,
  safeBox,
  type Spread,
  pageUnder,
  spreadAt,
  spreadIndexOf,
  spreadPages,
  spreadsOf,
  type StyleClip,
  swapPhotos,
  toSpread,
  trimBox,
  type View,
  linkCaption,
  withCaptions,
  zoomAt,
  zoomCrop,
} from '@photobook/core'
import {
  addPagesUntilItFits,
  changeSpec,
  continueOnNextPage,
  growToFit,
  shrinkToFit,
} from '@photobook/layouts'
import { captionFields, pageFields } from '@photobook/render'
import { replaceText, type TextMatch, wholeRange } from '@photobook/text'
import {
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react'
import { photoAddress } from '../book/address.ts'
import { fonts } from '../fonts.ts'
import { PrinterDialog } from '../setup/PrinterDialog.tsx'
import { type Actions, ArrangePanel } from './ArrangePanel.tsx'
import { Canvas, type Cropping, type Size } from './Canvas.tsx'
import { clipType, readClip } from './clip.ts'
import './Editor.css'
import { FramePanel } from './FramePanel.tsx'
import { movable, objectsOn } from './gestures.ts'
import { LayersPanel } from './LayersPanel.tsx'
import { describeObjects } from './names.ts'
import { PagePanel } from './PagePanel.tsx'
import { BackgroundsPanel } from './design/BackgroundsPanel.tsx'
import { CoverPanel } from './design/CoverPanel.tsx'
import { commitCover, type Desk } from './design/desk.ts'
import { LayoutsPanel } from './design/LayoutsPanel.tsx'
import { text as designText } from './design/text.ts'
import { ThemesPanel } from './design/ThemesPanel.tsx'
import { Tray } from './design/Tray.tsx'
import { PageSettings } from './pages/PageSettings.tsx'
import { PageStrip } from './pages/PageStrip.tsx'
import { useLive } from './preview.ts'
import { useFonts } from './resources.ts'
import { type EditorSettings, tidySettings } from './settings.ts'
import { StatusBar } from './StatusBar.tsx'
import { text } from './text.ts'
import { BookPanel } from './text/BookPanel.tsx'
import { FindPanel } from './text/FindPanel.tsx'
import { formattingOf } from './text/formatting.ts'
import { LinkPanel } from './text/LinkPanel.tsx'
import { LinePanel, ShapePanel } from './text/ShapePanel.tsx'
import { StylesPanel } from './text/StylesPanel.tsx'
import { TextBar } from './text/TextBar.tsx'
import { TextPanel } from './text/TextPanel.tsx'
import { focusText } from './text/TypingLayer.tsx'
import { useTyping } from './text/useTyping.ts'
import { words } from './text/words.ts'
import { TopBar } from './TopBar.tsx'
import { Message, Messages } from '../ui/Messages.tsx'
import { Panel } from '../ui/Panel.tsx'
import { Tabs } from '../ui/Tabs.tsx'

type StepName = keyof typeof text.steps
type Tab = { name: string; content: ReactNode }
type EditorTools = {
  pageIds: Id[]
  place: (photoIds: Id[]) => void
  showPage: (pageId: Id, objectId?: Id | null) => void
  enterSize: () => void
}
type Props = {
  editor: BookEditor
  sessionId: Id
  settings: EditorSettings
  readOnly?: boolean
  renderLibrary: (tools: EditorTools) => ReactNode
  onFiles: (files: FileList) => Promise<Id[]>
  renderTabs?: (tools: EditorTools) => Tab[]
  tabsKey?: number
  renderActions?: (tools: EditorTools) => ReactNode
  renderSide?: (tools: EditorTools) => ReactNode
  status?: ReactNode
  onHome?: () => void
}

const fitMargin = 44
const isTyping = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest('input:not([type=range], [type=checkbox]), select, textarea') !== null
const isOnControl = (target: EventTarget | null) =>
  target instanceof Element &&
  target.closest(':not(.for-readers *):is(button, input, select), [popover], dialog') !== null
const worksInFields = /^[01;\\f]$/i
const arrows: Record<string, Point> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
}

export function Editor({
  editor,
  sessionId,
  settings,
  readOnly = false,
  renderLibrary,
  onFiles,
  renderTabs,
  tabsKey = 0,
  renderActions,
  renderSide,
  status: moreStatus,
  onHome,
}: Props) {
  const { history, status } = useSyncExternalStore(editor.subscribe, editor.state)
  const { book } = history
  const [wantedIndex, setWantedIndex] = useState(0)
  const spreadIndex = Math.min(book.wall ? 0 : wantedIndex, spreadsOf(book).length - 1)
  const spread: Spread = spreadAt(book, spreadIndex)!
  const [wantedPageId, setWantedPageId] = useState<Id | null>(null)
  const [refusal, setRefusal] = useState<string | null>(null)
  const [wantedIds, setWantedIds] = useState<Id[]>([])
  const [inside, setInside] = useState<Id | null>(null)
  const [cropping, setCropping] = useState<Cropping | null>(null)
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  const [freeView, setFreeView] = useState<View | null>(null)
  const [fit, setFit] = useState<'spread' | 'page'>('spread')
  const [guidesToggled, setGuidesToggled] = useState(false)
  const [trimmed, setTrimmed] = useState(false)
  const [precise, setPrecise] = useState(false)
  const [guidesForAll, setGuidesForAll] = useState(false)
  const [panelShown, setPanelShown] = useState(true)
  const [styleClip, setStyleClip] = useState<StyleClip | null>(null)
  const [lostPhotos, setLostPhotos] = useState(0)
  const [isMeasuring, setMeasuring] = useState(false)
  const [isPastingInPlace, setPastingInPlace] = useState(false)
  const [isFinding, setFinding] = useState(false)
  const drawable = useFonts(book)
  const live = useLive()
  const guidesShown = settings.showGuides !== guidesToggled

  const scene = { book, spread }
  const pages = spreadPages(spread)
  const chosen = objectsOn(scene, wantedIds).toSorted(
    (a, b) => wantedIds.indexOf(a.id) - wantedIds.indexOf(b.id),
  )
  const selection = chosen.map(({ id }) => id)
  const free = chosen.filter(({ locked }) => !locked)
  const frames = chosen.filter((object) => object.kind === 'photo')
  const freeFrames = frames.filter(({ locked }) => !locked)
  const homePage =
    pages.find(({ objects }) => objects.some(({ id }) => id === selection[0])) ?? null
  const activePage =
    homePage ?? pages.find(({ id }) => id === wantedPageId) ?? spread.right ?? pages[0]!
  const fitBox =
    fit === 'spread'
      ? printedBox(book, spread)
      : trimBox(book, homePage ?? spread.right ?? pages[0]!)
  const view = freeView ?? fitView(fitBox, size, fitMargin)
  const crop = cropping && selection.includes(cropping.id) ? cropping : null

  const select = (ids: Id[], group: Id | null = null) => {
    setWantedIds(ids)
    setInside(group)
  }
  const commit = (
    commands: Command[],
    name: StepName | (string & {}),
    { ids, ...options }: EditOptions & { ids?: Id[] } = {},
  ) => {
    if (readOnly || !commands.length) return false
    const known = text.steps[name as StepName] ?? name
    try {
      const isDone = editor.edit(commands, { name: known, ...options })
      if (isDone && ids) select(ids)
      setRefusal(null)
      return isDone
    } catch (error) {
      setRefusal(error instanceof Error ? error.message : String(error))
      return false
    }
  }
  const change = (changes: ObjectChanges, name: StepName | (string & {}), merge?: string) =>
    commit(changeOnSpread(book, spread, changes), name, {
      ...(merge && { merge: { key: `${merge} ${selection.join()}`, pause: 1000 } }),
    })
  const moveAll = (changes: ObjectChanges, name: StepName) =>
    change(carryCaptions(objectsOn(scene), changes), name)
  const changeAll = (values: ObjectChanges[string], name: StepName, objects = chosen) =>
    change(Object.fromEntries(objects.map(({ id }) => [id, values])), name)
  const changeFree = (values: ObjectChanges[string], name: string, slide?: string) =>
    change(Object.fromEntries(free.map(({ id }) => [id, values])), name, slide)

  const typing = useTyping({
    book,
    drawable,
    spread,
    selection,
    readOnly,
    tidying: tidySettings(settings),
    commit,
    onFollow: (pageId, boxId) => {
      const index = spreadIndexOf(book, pageId)
      if (index !== spreadIndex) openSpread(index)
      select([boxId])
    },
  })
  const formatting = formattingOf(book, free, typing, commit)
  const freeTexts = free.filter((object) => object.kind === 'text')
  const freeShapes = free.filter((object) => object.kind === 'shape')
  const freeLines = free.filter((object) => object.kind === 'line')
  const isAll = (some: unknown[]) => some.length > 0 && some.length === chosen.length

  function openSpread(index: number) {
    const last = spreadsOf(editor.state().history.book).length - 1
    setWantedIndex(Math.min(last, Math.max(-1, index)))
    setRefusal(null)
    select([])
    setCropping(null)
  }
  function zoomTo(scale: number) {
    setFreeView(zoomAt(view, { x: size.width / 2, y: size.height / 2 }, scale))
  }
  function fitTo(what: 'spread' | 'page') {
    setFit(what)
    setFreeView(null)
  }
  function acceptCrop() {
    if (crop) change({ [crop.id]: { crop: crop.crop } }, 'crop')
    setCropping(null)
  }
  function add(kind: NewKind) {
    const { commands, ids } = addObject(book, spread, kind)
    if (commit(commands, text.added[kind], { ids }) && kind === 'text' && ids[0]) {
      typing.begin(ids[0], { isFresh: true })
    }
  }
  function fitText(work: typeof growToFit, name: string) {
    const box = typing.box
    const page = pages.find(({ objects }) => objects.some(({ id }) => id === box?.id))
    return Boolean(box && page && commit(work(book, page.id, box.id, fonts), name))
  }
  function continueText(work: typeof addPagesUntilItFits, name: string) {
    if (!typing.box) return
    try {
      commit(work(book, typing.box.storyId, fonts), name)
    } catch (error) {
      setRefusal(error instanceof Error ? error.message : String(error))
    }
  }
  function addField(field: FieldName) {
    const story = typing.story ?? null
    if (typing.isOn) typing.insert([[{ field }]], words.steps.field)
    else if (story) {
      const { to } = wholeRange(story)
      const next = replaceText(story, { from: to, to }, [[{ field }]])
      commit([{ type: 'putStories', stories: [next.story] }], words.steps.field)
    }
    requestAnimationFrame(focusText)
  }
  function showMatch({ pageId, objectId, range }: TextMatch) {
    openSpread(spreadIndexOf(book, pageId))
    select([objectId])
    typing.begin(objectId, { range, takesFocus: false })
  }
  function drop(photoIds: Id[], at: Point) {
    const { commands, ids } = dropPhotos(book, spread, photoIds, at)
    commit(commands, 'place', { ids })
  }
  async function dropFiles(files: FileList, at: Point) {
    if (readOnly) return
    const photoIds = await onFiles(files)
    const now = editor.state().history.book
    const current = spreadAt(now, spreadIndexOf(now, pages[0]!.id))
    if (!current) return
    const { commands, ids } = dropPhotos(now, current, photoIds, at)
    if (ids.length) commit(commands, 'place', { ids })
  }
  function place(photoIds: Id[]) {
    const empty = objectsOn(scene).find(
      (object) => object.kind === 'photo' && !object.photoId && !object.locked && !object.hidden,
    )
    const target = (freeFrames[0] ?? empty)?.id ?? null
    const middle = center(safeBox(book, spread.right ?? pages[0]!))
    const { commands, ids } = dropPhotos(book, spread, photoIds, middle, target)
    commit(commands, 'place', { ids })
  }

  async function paste(
    { sessionId: from, clip }: { sessionId: Id | null; clip: Clip },
    inPlace: boolean,
  ) {
    const known = new Set(Object.values(book.photos).map(({ fingerprint }) => fingerprint))
    const wanted = clip.photos
      .map(({ fingerprint }) => fingerprint)
      .filter((print) => !known.has(print))
    const lost =
      wanted.length && from ? await window.editing.copyPhotos(from, sessionId, wanted) : wanted
    const lostIds = new Set(
      clip.photos.filter(({ fingerprint }) => lost.includes(fingerprint)).map(({ id }) => id),
    )
    setLostPhotos(lostIds.size)
    const kept: Clip = {
      ...clip,
      photos: clip.photos.filter(({ id }) => !lostIds.has(id)),
      objects: clip.objects.map(({ side, object }) => ({
        side,
        object:
          object.kind === 'photo' && object.photoId && lostIds.has(object.photoId)
            ? { ...object, photoId: null }
            : object,
      })),
    }
    const by = inPlace ? 0 : freePasteStep(spread, kept)
    const { commands, ids } = pasteObjects(editor.state().history.book, spread, kept, {
      x: by,
      y: by,
    })
    commit(commands, 'paste', { ids })
  }
  function tellCopied(ids: Id[]) {
    const isPart = objectsOn(scene, ids).some(
      (object) => object.kind === 'text' && isLinked(book, object.storyId),
    )
    if (isPart) setRefusal(words.copiedWhole)
  }
  function duplicate() {
    const clip = copyObjects(book, spread, withCaptions(book, selection))
    const { commands, ids } = pasteObjects(book, spread, clip, { x: pasteStep, y: pasteStep })
    if (ids.length) commit(commands, 'duplicate', { ids })
    tellCopied(selection)
  }
  const deletion = (ids = selection) =>
    pages.flatMap((page): Command[] => {
      const objectIds = page.objects
        .filter(({ id, locked }) => ids.includes(id) && !locked)
        .map(({ id }) => id)
      return objectIds.length ? [{ type: 'deleteObjects', pageId: page.id, objectIds }] : []
    })
  const groupAll = (groupId: Id | null) =>
    pages.flatMap((page): Command[] => {
      const objectIds = page.objects.filter(({ id }) => selection.includes(id)).map(({ id }) => id)
      return objectIds.length ? [{ type: 'groupObjects', pageId: page.id, objectIds, groupId }] : []
    })
  const pair = frames.length === 1 && chosen.find(({ kind }) => kind === 'text')

  const actions: Actions = {
    align: (edge, to) => {
      const page = homePage ?? pages[0]!
      const within = {
        selection: boxOf(chosen),
        page: trimBox(book, page),
        safe: safeBox(book, page),
      }[to]
      moveAll(align(free, edge, within), 'align')
    },
    distribute: (axis, gap) => moveAll(distribute(free, axis, gap), 'distribute'),
    matchSize: (what) => change(matchSize(free, what), 'size'),
    place: moveAll,
    group: () => {
      if (selection.length > 1) commit(groupAll(newId()), 'group')
    },
    ungroup: () => {
      if (chosen.some(({ groupId }) => groupId)) commit(groupAll(null), 'ungroup')
      setInside(null)
    },
    reorder: (step) =>
      commit(
        pages.flatMap((page) => reorder(page, selection, step)),
        'order',
      ),
    toggleLock: () => {
      const locked = !chosen.every((object) => object.locked)
      changeAll({ locked }, locked ? 'lock' : 'unlock')
    },
    toggleHidden: () => {
      const hidden = !chosen.every((object) => object.hidden)
      changeAll({ hidden }, hidden ? 'hide' : 'show')
    },
    copy: () => document.execCommand('copy'),
    cut: () => document.execCommand('cut'),
    paste: () => void window.editing.paste(),
    duplicate,
    remove: () => commit(deletion(), 'delete', { ids: [] }),
    copyStyle: () => setStyleClip(chosen[0] ? copyStyle(book, chosen[0]) : null),
    pasteStyle: () => {
      if (styleClip) commit(pasteStyle(book, spread, selection, styleClip), 'style')
    },
    linkCaption: () => {
      if (pair && frames[0]) commit(linkCaption(book, spread, frames[0].id, pair.id), 'caption')
    },
    unlinkCaption: () => changeAll({ captionId: null }, 'unlink', frames),
    swap: () => {
      const [a, b] = freeFrames
      if (a && b) commit(swapPhotos(book, spread, a.id, b.id), 'swap')
    },
  }

  function escape() {
    if (crop) setCropping(null)
    else if (inside)
      select(
        objectsOn(scene)
          .filter(({ groupId }) => groupId === inside)
          .map(({ id }) => id),
      )
    else select([])
  }

  const ctrlKeys: Record<string, () => void> = {
    z: () => (crop ? setCropping(null) : void editor.undo()),
    y: () => void editor.redo(),
    d: duplicate,
    g: actions.group,
    l: actions.toggleLock,
    a: () =>
      select(
        objectsOn(scene)
          .filter(({ hidden, locked }) => !hidden && !locked)
          .map(({ id }) => id),
      ),
    ']': () => actions.reorder('forward'),
    '[': () => actions.reorder('backward'),
    '0': () => fitTo('spread'),
    '1': () => zoomTo(fullSize),
    ';': () => setGuidesToggled((isToggled) => !isToggled),
    '\\': () => setPanelShown((isShown) => !isShown),
    f: () => setFinding(true),
  }
  const ctrlShiftKeys: Record<string, () => void> = {
    z: () => void editor.redo(),
    g: actions.ungroup,
    v: () => {
      setPastingInPlace(true)
      void window.editing.paste()
    },
  }
  const plainKeys: Record<string, () => void> = {
    Delete: actions.remove,
    Backspace: actions.remove,
    PageUp: () => openSpread(spreadIndex - 1),
    PageDown: () => openSpread(spreadIndex + 1),
    Escape: escape,
    t: () => add('text'),
    p: () => add('photo'),
    w: () => setTrimmed((isTrimmed) => !isTrimmed),
    Enter: () => {
      if (crop) acceptCrop()
      else if (
        frames.length === 1 &&
        chosen.length === 1 &&
        frames[0]?.photoId &&
        !frames[0].locked
      ) {
        setCropping({ id: frames[0].id, crop: frames[0].crop })
      } else if (typing.box) typing.begin(typing.box.id)
    },
  }

  function cropByKey(event: KeyboardEvent, arrow: Point | undefined): boolean {
    const [frame] = frames
    const photo = frame?.photoId ? book.photos[frame.photoId] : undefined
    if (!crop || !frame || !photo) return false
    const step = event.shiftKey ? 10 : 1
    const zoom = { '+': 1.05, '=': 1.05, '-': 1 / 1.05 }[event.key]
    if (arrow) {
      const by = { x: arrow.x * step, y: arrow.y * step }
      setCropping({ id: crop.id, crop: panCrop(photo, frame, crop.crop, by) })
    } else if (zoom) {
      setCropping({ id: crop.id, crop: zoomCrop(photo, frame, crop.crop, crop.crop.zoom * zoom) })
    }
    return Boolean(arrow ?? zoom)
  }

  function runKey(event: KeyboardEvent): boolean {
    const isCtrl = event.ctrlKey || event.metaKey
    if (isCtrl) {
      const work = (event.shiftKey ? ctrlShiftKeys : ctrlKeys)[event.key.toLowerCase()]
      work?.()
      return Boolean(work)
    }
    if (isOnControl(event.target) && !/^(Page|Escape|.$)/.test(event.key)) return false
    const arrow = arrows[event.key]
    if (cropByKey(event, arrow)) return true
    if (arrow) {
      const objects = movable(scene, withCaptions(book, selection))
      const step = settings.nudge * (event.shiftKey ? 10 : 1)
      change(moveObjects(objects, { x: arrow.x * step, y: arrow.y * step }), 'move', 'nudge')
      return objects.length > 0
    }
    const work = plainKeys[event.key.length === 1 ? event.key.toLowerCase() : event.key]
    work?.()
    return Boolean(work)
  }

  const press = useEffectEvent((event: KeyboardEvent) => {
    const isElsewhere = document.querySelector('dialog[open], .menu:popover-open') !== null
    const isCtrl = event.ctrlKey || event.metaKey
    const isHeld = isTyping(event.target) && !(isCtrl && worksInFields.test(event.key))
    if (isElsewhere || isHeld || event.defaultPrevented || event.altKey) return
    if (typing.isOn && !isCtrl) {
      if (event.key === 'Escape') typing.end()
      else if (!isOnControl(event.target)) focusText()
      return
    }
    if (runKey(event)) event.preventDefault()
  })
  const useClipboard = useEffectEvent((event: ClipboardEvent) => {
    if (isTyping(event.target) || !event.clipboardData) return
    if (event.type === 'paste') {
      const found = readClip(event.clipboardData.getData(clipType))
      setPastingInPlace(false)
      if (!found) return
      event.preventDefault()
      void paste(found, isPastingInPlace)
      return
    }
    if (!selection.length) return
    const isCut = event.type === 'cut'
    const taken = objectsOn(scene, withCaptions(book, selection))
      .filter(({ locked }) => !isCut || !locked)
      .map(({ id }) => id)
    if (!taken.length) return
    const clip = copyObjects(book, spread, taken)
    event.preventDefault()
    event.clipboardData.setData(clipType, JSON.stringify({ sessionId, clip }))
    if (isCut) commit(deletion(taken), 'cut', { ids: [] })
    tellCopied(taken)
  })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => press(event)
    const onClip = (event: ClipboardEvent) => useClipboard(event)
    window.addEventListener('keydown', onKey)
    for (const type of ['copy', 'cut', 'paste'] as const) document.addEventListener(type, onClip)
    return () => {
      window.removeEventListener('keydown', onKey)
      for (const type of ['copy', 'cut', 'paste'] as const)
        document.removeEventListener(type, onClip)
    }
  }, [])

  const address = useCallback(
    (photo: Photo, kind: 'thumbnail' | 'preview') => photoAddress(sessionId, photo, kind),
    [sessionId],
  )

  const shownIds = pages.map(({ id }) => id).join(' ')
  const pageIds = useMemo(() => shownIds.split(' '), [shownIds])
  const tools: EditorTools = {
    pageIds,
    place,
    showPage: (pageId, objectId) => {
      openSpread(spreadIndexOf(editor.state().history.book, pageId))
      if (objectId) select([objectId])
    },
    enterSize: () => setMeasuring(true),
  }
  const sidePanel = renderSide?.(tools)
  const desk: Desk = {
    book,
    sessionId,
    readOnly,
    units: settings.units,
    spread,
    spreadIndex,
    page: activePage,
    commit,
    latest: () => editor.state().history.book,
    flush: editor.flush,
    open: openSpread,
    setPage: (id) => {
      select([])
      setWantedPageId(id)
    },
    tell: setRefusal,
  }
  const leftTabs: [Tab, ...Tab[]] = [
    { name: text.photosTab, content: renderLibrary(tools) },
    { name: designText.tabs.layouts, content: <LayoutsPanel desk={desk} /> },
    { name: designText.tabs.themes, content: <ThemesPanel desk={desk} /> },
    { name: designText.tabs.backgrounds, content: <BackgroundsPanel desk={desk} /> },
    {
      name: words.stylesTab,
      content: <StylesPanel book={book} precise={precise} onCommit={commit} />,
    },
    ...(renderTabs?.(tools) ?? []),
  ]

  return (
    <div className="editor">
      <TopBar
        title={book.title}
        status={status}
        history={history}
        precise={precise}
        actions={renderActions?.(tools)}
        onHome={onHome}
        onPanel={() => setPanelShown((isShown) => !isShown)}
        onUndo={() => editor.undo()}
        onRedo={() => editor.redo()}
        onJump={(to) => editor.jump(to)}
        onAdd={add}
        onPrecise={setPrecise}
      />
      <div className="editor-middle">
        {panelShown && (
          <Panel label={text.leftPanel} resizeLabel={text.resizePanel}>
            <Tabs key={tabsKey} label={text.leftPanel} tabs={leftTabs} />
          </Panel>
        )}
        <main
          className="editor-center"
          onPointerDownCapture={({ target, clientX, currentTarget }) => {
            if (!(target as Element).closest('.editor-canvas')) return
            const x = clientX - currentTarget.getBoundingClientRect().left
            setWantedPageId(pageUnder(spread, toSpread(view, { x, y: 0 }).x).id)
          }}
        >
          <Canvas
            book={book}
            drawable={drawable}
            typing={typing}
            textKeys={{
              onUndo: () => editor.undo(),
              onRedo: () => editor.redo(),
              onToggle: formatting.toggle,
            }}
            spread={spread}
            view={view}
            size={size}
            selection={selection}
            inside={inside}
            cropping={crop}
            settings={settings}
            guidesShown={guidesShown}
            precise={precise}
            trimmed={trimmed}
            guidesForAll={guidesForAll}
            live={live}
            address={address}
            onSize={setSize}
            onView={setFreeView}
            onSelect={select}
            onCrop={setCropping}
            onAcceptCrop={acceptCrop}
            onCommit={(commands, name, ids) => commit(commands, name, ids ? { ids } : {})}
            onDrop={drop}
            onDropFiles={(files, at) => void dropFiles(files, at)}
          >
            <ul className="for-readers" aria-label={text.objects}>
              {describeObjects(book, spread).map(({ id, words: name }) => (
                <li key={id}>
                  <button
                    type="button"
                    aria-pressed={selection.includes(id)}
                    onFocus={() => select([id])}
                    onClick={() => select([id])}
                  >
                    {name}
                  </button>
                </li>
              ))}
            </ul>
          </Canvas>
          {!crop && (
            <TextBar
              book={book}
              typing={typing}
              view={view}
              live={live}
              spread={spread}
              size={size}
              onShrink={() =>
                fitText(
                  (from, pageId, id) => shrinkToFit(from, pageId, fonts, (box) => box.id === id),
                  words.steps.shrink,
                )
              }
              onGrow={() => fitText(growToFit, words.steps.grow)}
              onGoOn={() => continueText(continueOnNextPage, words.steps.goOn)}
              onAddPages={() => continueText(addPagesUntilItFits, words.steps.addPages)}
            />
          )}
          <Tray desk={desk} onPlace={place} />
        </main>
        <div className="editor-side">
          {isFinding && (
            <FindPanel
              book={book}
              onShow={showMatch}
              onReplace={(commands, name) => {
                commit(commands, name)
                return editor.state().history.book
              }}
              onClose={() => setFinding(false)}
            />
          )}
          {sidePanel}
          <aside
            className="settings-panel"
            aria-label={text.settingsPanel}
            hidden={Boolean(sidePanel)}
          >
            {chosen.length ? (
              <>
                {freeFrames.length > 0 && freeFrames.length === chosen.length && (
                  <FramePanel
                    book={book}
                    spread={spread}
                    frames={freeFrames}
                    cropping={crop}
                    address={address}
                    onChange={(values, name, slide) =>
                      change(
                        Object.fromEntries(freeFrames.map((frame) => [frame.id, values(frame)])),
                        name,
                        slide,
                      )
                    }
                    onCrop={setCropping}
                    onAcceptCrop={acceptCrop}
                    onFill={(area) => {
                      const [frame] = freeFrames
                      if (frame) commit(fillWith(book, spread, frame.id, area), 'fill')
                    }}
                  />
                )}
                {isAll(freeTexts) && (
                  <TextPanel
                    book={book}
                    boxes={freeTexts}
                    typing={typing}
                    formatting={formatting}
                    fields={{
                      ...(homePage && pageFields(book, homePage)),
                      ...(homePage && typing.box && captionFields(book, homePage, typing.box)),
                    }}
                    units={settings.units}
                    precise={precise}
                    onBox={(values, slide) => changeFree(values, words.steps.box, slide)}
                    onField={addField}
                    onEdit={() => typing.box && typing.begin(typing.box.id)}
                  />
                )}
                {isAll(freeTexts) && !readOnly && (
                  <LinkPanel book={book} boxes={freeTexts} typing={typing} onCommit={commit} />
                )}
                {isAll(freeShapes) && (
                  <ShapePanel
                    shapes={freeShapes}
                    precise={precise}
                    onChange={(values, slide) => changeFree(values, words.steps.shape, slide)}
                  />
                )}
                {isAll(freeLines) && (
                  <LinePanel
                    lines={freeLines}
                    onChange={(values, slide) => changeFree(values, words.steps.line, slide)}
                  />
                )}
                {!crop && (
                  <ArrangePanel
                    book={book}
                    page={homePage}
                    objects={chosen}
                    settings={settings}
                    precise={precise}
                    isStyleReady={chosen.some(({ kind }) => kind === styleClip?.kind)}
                    actions={actions}
                  />
                )}
              </>
            ) : spreadIndex < 0 ? (
              <CoverPanel desk={desk} onMeasure={() => setMeasuring(true)} />
            ) : (
              <>
                <PagePanel
                  book={book}
                  spread={spread}
                  settings={settings}
                  precise={precise}
                  guidesForAll={guidesForAll}
                  onGuidesForAll={setGuidesForAll}
                  onChange={(commands, slide) =>
                    commit(commands, 'guide', slide ? { merge: { key: slide, pause: 1000 } } : {})
                  }
                  onMeasurements={() => setMeasuring(true)}
                >
                  <PageSettings desk={desk} />
                </PagePanel>
                <BookPanel
                  book={book}
                  onChange={(values, slide) =>
                    commit([{ type: 'changeBook', values }], words.steps.book, {
                      merge: { key: `book ${slide}`, pause: 1000 },
                    })
                  }
                />
              </>
            )}
            {precise && !crop && (
              <LayersPanel
                book={book}
                pages={pages}
                selection={selection}
                onSelect={(id) => select([id])}
                onReorder={(page, id, step) => commit(reorder(page, [id], step), 'order')}
                onChange={(id, values, name) => change({ [id]: values }, name)}
              />
            )}
          </aside>
        </div>
      </div>
      <PageStrip desk={desk} />
      <StatusBar
        book={book}
        spread={spread}
        spreadIndex={spreadIndex}
        view={view}
        live={live}
        cropping={crop}
        guidesShown={guidesShown}
        trimmed={trimmed}
        more={moreStatus}
        onTurn={(by) => openSpread(spreadIndex + by)}
        onScale={zoomTo}
        onFit={fitTo}
        onGuides={ctrlKeys[';']!}
        onTrimmed={plainKeys.w!}
      />
      <Messages />
      {refusal && <Message kind="info" message={refusal} onClose={() => setRefusal(null)} />}
      {lostPhotos > 0 && (
        <Message
          kind="warn"
          message={text.lostPhotos(lostPhotos)}
          onClose={() => setLostPhotos(0)}
        />
      )}
      {isMeasuring && (
        <PrinterDialog
          spec={book.spec}
          pages={book.pages.length}
          units={settings.units}
          onClose={() => setMeasuring(false)}
          onSave={(profile) => {
            commitCover(desk, changeSpec(book, { profile }), text.measurements)
            setMeasuring(false)
          }}
        />
      )}
    </div>
  )
}
