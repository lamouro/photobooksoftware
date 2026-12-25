import {
  allPages,
  facingPages,
  applyCommands,
  type Book,
  type Command,
  coverSpread,
  type CustomLayout,
  type Id,
  type Layout,
  type Spacing,
  spreadIndexOf,
  spreadPages,
  spreadsOf,
  writeMeasure,
} from '@photobook/core'
import {
  autoflow,
  fillEmpty,
  findLayout,
  layOut,
  layoutFromPage,
  layoutsFor,
  mirrorPage,
  photoSlots,
  readLayoutFile,
  redoSpread,
  respace,
  shufflePhotos,
  spacingOf,
  trayOf,
  withTray,
  writeLayoutFile,
} from '@photobook/layouts'
import { Ellipsis, FlipHorizontal2, Plus, Star, UnfoldHorizontal } from 'lucide-react'
import { type DragEvent, useMemo, useRef, useState } from 'react'
import { Button } from '../../ui/Button.tsx'
import { Flyout } from '../../ui/Flyout.tsx'
import { IconButton } from '../../ui/IconButton.tsx'
import { Menu } from '../../ui/Menu.tsx'
import { Select } from '../../ui/Select.tsx'
import { Slider } from '../../ui/Slider.tsx'
import { dragUse } from '../../library/dragging.ts'
import { type Scene, shapeOf } from '../pages/draw.ts'
import { ScenePicture, useStable } from '../pages/ScenePicture.tsx'
import { commitCover, type Desk, sliding } from './desk.ts'
import './design.css'
import { FileInput } from './FileInput.tsx'
import { saveFile } from './files.ts'
import { NameDialog } from './NameDialog.tsx'
import { allLayouts, savedLayouts, useSavedLayouts } from './saved.ts'
import { pageName } from '../text.ts'
import { text } from './text.ts'

const heldBy = ({ kind, slots }: Pick<Layout, 'kind' | 'slots'>) =>
  photoSlots({ id: '', name: '', kind, slots }).length

function sceneOf(book: Book, pageId: Id, kind: Layout['kind']): Scene {
  if (kind === 'cover') return { book, spread: coverSpread(book) }
  if (kind === 'spread') return { book, spread: spreadsOf(book)[spreadIndexOf(book, pageId)]! }
  return { book, spread: { left: null, right: allPages(book).find(({ id }) => id === pageId)! } }
}

type CardProps = {
  scene: Scene
  pageId: Id
  layout: Layout
  sessionId: Id
  isCurrent: boolean
  disabled: boolean
  onChoose: () => void
  onDrag: (event: DragEvent) => void
}

function LayoutCard(props: CardProps) {
  const { scene, pageId, layout, sessionId, isCurrent, disabled, onChoose, onDrag } = props
  const make = useMemo(
    () => () => {
      const next = applyCommands(scene.book, layOut(scene.book, pageId, layout))
      return sceneOf(next, pageId, layout.kind)
    },
    [scene, pageId, layout],
  )
  return (
    <button
      type="button"
      className="design-card"
      aria-pressed={isCurrent}
      aria-label={layout.name}
      title={layout.name}
      disabled={disabled}
      draggable
      onDragStart={onDrag}
      onClick={onChoose}
    >
      <ScenePicture make={make} sessionId={sessionId} shape={shapeOf(scene)} size="strip" />
    </button>
  )
}

type Group = { title: string; layouts: Layout[] }

function grouped(found: Layout[], count: number): Group[] {
  const own = found.filter((layout) => 'favorite' in layout) as CustomLayout[]
  const byCount = Map.groupBy(
    found.filter((layout) => !('favorite' in layout)),
    heldBy,
  )
  const counts = [...byCount.keys()].toSorted((a, b) => (a || Infinity) - (b || Infinity))
  const order = [...counts.filter((each) => each === count), ...counts.filter((c) => c !== count)]
  return [...order.slice(0, 1), ...(own.length ? (['own'] as const) : []), ...order.slice(1)].map(
    (key) =>
      key === 'own'
        ? {
            title: text.myLayouts,
            layouts: own.toSorted((a, b) => Number(b.favorite) - Number(a.favorite)),
          }
        : { title: text.photos(key), layouts: byCount.get(key) ?? [] },
  )
}

export function LayoutsPanel({ desk }: { desk: Desk }) {
  const { book, page, spread, sessionId, readOnly, units, commit, latest, tell, setPage } = desk
  const saved = useSavedLayouts()
  const [wantsBoth, setBoth] = useState(false)
  const [isNaming, setNaming] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const turn = useRef(0)
  const pages = spreadPages(spread)
  const isPair = facingPages(book, page.id) !== null
  const isCover = page.kind === 'cover'
  const current = findLayout(allLayouts(book), page.layoutId)
  const kind = isCover ? 'cover' : wantsBoth && isPair ? 'spread' : 'page'
  const targets = kind === 'spread' ? pages : [page]
  const isLocked = targets.some(({ locked }) => locked)
  const disabled = readOnly || isLocked
  const scene = useStable(sceneOf(book, page.id, kind))
  const found = useMemo(
    () => layoutsFor(scene.book, page.id, kind, allLayouts(scene.book, saved)),
    [scene, page.id, kind, saved],
  )
  const ids = targets.map(({ id }) => id)
  const count =
    new Set(
      targets.flatMap(({ objects }) =>
        objects.flatMap((object) => (object.kind === 'photo' && object.photoId) || []),
      ),
    ).size + trayOf(book, ids).length
  const groups =
    kind === 'cover' ? [{ title: text.coverLayouts, layouts: found }] : grouped(found, count)

  const apply = (layout: Layout, pageId: Id) => {
    const now = latest()
    if (allPages(now).find(({ id }) => id === pageId)?.locked) {
      tell(text.locked)
      return
    }
    const isOwn = 'favorite' in layout && !now.layouts?.some(({ id }) => id === layout.id)
    const copied: Command[] = isOwn
      ? [
          {
            type: 'changeBook',
            values: { layouts: [...(now.layouts ?? []), layout as CustomLayout] },
          },
        ]
      : []
    commit([...copied, ...layOut(now, pageId, layout)], text.steps.layout)
  }
  const space = (values: Partial<Spacing>, slide: string) => {
    const now = latest()
    const applied = respace(now, page.id, values, allLayouts(now))
    commit(withTray(now, ids, applied), text.steps.spacing, sliding(`${slide} ${page.id}`))
  }
  const spacing = isCover ? null : spacingOf(book, page.id)
  const flow = () => {
    if (!current || !photoSlots(current).length) return
    const { commands, photos, leftOut } = autoflow(book, current, {
      photoIds: null,
      order: 'date',
      into: 'end',
    })
    const over = leftOut.filter(({ reason }) => reason === 'noRoom').length
    if (photos && !commitCover(desk, commands, text.steps.flow)) return
    if (over) tell(text.flowedOver(over))
    else if (!photos) tell(text.nothingToFlow)
  }

  const select = pages.length === 2 && (
    <Select
      label={text.layoutsFor}
      value={kind === 'spread' ? 'both' : page.id}
      options={[
        ...pages.map(
          (item) =>
            [item.id, item.kind === 'page' ? text.left(item.order + 1) : pageName(item)] as const,
        ),
        ...(isPair ? ([['both', text.both]] as const) : []),
      ]}
      onChange={(next) => {
        setBoth(next === 'both')
        if (next !== 'both') setPage(next)
      }}
    />
  )

  return (
    <div className="shelf-row">
      {(!isCover || isLocked) && (
        <div className="shelf-lead">
          {select}
          {isLocked ? (
            <div>
              <p className="hint">{text.locked}</p>
              <Button
                disabled={readOnly}
                onClick={() =>
                  commit(
                    ids.map((pageId) => ({
                      type: 'changePage',
                      pageId,
                      values: { locked: false },
                    })),
                    text.unlock,
                  )
                }
              >
                {text.unlock}
              </Button>
            </div>
          ) : (
            <div>
              <IconButton
                icon={Plus}
                label={text.saveLayout}
                words={text.saveLayoutWord}
                disabled={!page.objects.length}
                onClick={() => setNaming(true)}
              />
              <IconButton
                icon={FlipHorizontal2}
                label={text.mirror}
                words={text.mirror}
                disabled={disabled || !current}
                onClick={() =>
                  commit(
                    withTray(book, ids, mirrorPage(book, page.id, allLayouts(book))),
                    text.steps.mirror,
                  )
                }
              />
              {spacing && current && (
                <Flyout icon={UnfoldHorizontal} label={text.spacing} words={text.spacing}>
                  <fieldset className="page-settings pairs" disabled={readOnly}>
                    {(['gap', 'margin'] as const).map((key) => (
                      <Slider
                        key={key}
                        label={text[key]}
                        min={0}
                        max={key === 'gap' ? 36 : 108}
                        step={1}
                        value={Math.round(spacing[key])}
                        show={(value) => writeMeasure(value, units)}
                        onChange={(value) => space({ [key]: value }, key)}
                      />
                    ))}
                  </fieldset>
                </Flyout>
              )}
              <Menu
                icon={Ellipsis}
                label={text.more}
                items={[
                  {
                    name: text.redo,
                    disabled: disabled || !count,
                    onChoose: () => {
                      commit(redoSpread(book, page.id, turn.current), text.steps.redo)
                      turn.current += 1
                    },
                  },
                  {
                    name: text.shuffle,
                    disabled: disabled || count < 2,
                    onChoose: () => commit(shufflePhotos(book, page.id), text.steps.shuffle),
                  },
                  {
                    name: text.fillEmpty,
                    disabled,
                    onChoose: () => commit(fillEmpty(book, page.id), text.steps.fill),
                  },
                  {
                    name: text.flow,
                    disabled: readOnly || !current || !photoSlots(current).length,
                    onChoose: flow,
                  },
                  { name: text.importLayout, onChoose: () => file.current?.click() },
                ]}
              />
            </div>
          )}
        </div>
      )}
      <div className="shelf-scroll">
        {groups.map(({ title, layouts }) => (
          <section key={title} aria-label={title} className="shelf-group">
            <h2>{title}</h2>
            {layouts.map((layout) => {
              const own = saved.find(({ id }) => id === layout.id)
              const card = (
                <LayoutCard
                  key={layout.id}
                  scene={scene}
                  pageId={page.id}
                  layout={layout}
                  sessionId={sessionId}
                  isCurrent={current?.id.replace(/\.mirrored$/, '') === layout.id}
                  disabled={disabled}
                  onChoose={() => apply(layout, page.id)}
                  onDrag={(event) => dragUse(event, (pageId) => apply(layout, pageId))}
                />
              )
              return own ? (
                <div key={layout.id} className="own-card">
                  {card}
                  <div>
                    <IconButton
                      icon={Star}
                      label={own.favorite ? text.unfavorite : text.favorite}
                      aria-pressed={own.favorite}
                      onClick={() => savedLayouts.put({ ...own, favorite: !own.favorite })}
                    />
                    <Menu
                      icon={Ellipsis}
                      label={text.layoutActions(own.name)}
                      items={[
                        {
                          name: text.exportLayout,
                          onChoose: () => saveFile(own.name, writeLayoutFile(own)),
                        },
                        { name: text.deleteLayout, onChoose: () => savedLayouts.remove(own.id) },
                      ]}
                    />
                  </div>
                </div>
              ) : (
                card
              )
            })}
          </section>
        ))}
      </div>
      <FileInput
        input={file}
        onText={(content) => {
          const layout = readLayoutFile(content)
          if (layout) savedLayouts.put(layout)
          else tell(text.badLayout)
        }}
      />
      {isNaming && (
        <NameDialog
          title={text.saveLayout}
          first={text.myLayout}
          onClose={() => setNaming(false)}
          onSave={(name) => savedLayouts.put(layoutFromPage(book, page, name))}
        />
      )}
    </div>
  )
}
