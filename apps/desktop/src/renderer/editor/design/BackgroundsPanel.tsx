import {
  type Background,
  backgroundCrop,
  blankPage,
  type Book,
  type Color,
  type Command,
  type Page,
  type Photo,
  spreadPages,
} from '@photobook/core'
import { paintPanel } from '@photobook/layouts'
import { patternNames } from '@photobook/render'
import { SlidersHorizontal } from 'lucide-react'
import { type DragEvent, useCallback, useState } from 'react'
import { photoAddress } from '../../book/address.ts'
import { dragUse } from '../../library/dragging.ts'
import { Flyout } from '../../ui/Flyout.tsx'
import { Select } from '../../ui/Select.tsx'
import { Slider } from '../../ui/Slider.tsx'
import { Switch } from '../../ui/Switch.tsx'
import { ColorField } from '../ColorField.tsx'
import type { Scene } from '../pages/draw.ts'
import { ScenePicture } from '../pages/ScenePicture.tsx'
import { type Desk, sliding } from './desk.ts'
import './design.css'
import { text } from './text.ts'
import { sampleBook } from './theme-scene.ts'

type Scope = keyof typeof text.scopes
type Part = keyof typeof text.coverScopes
type PhotoBackground = Extract<Background, { kind: 'photo' }>

const paper: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 0 }
const ink: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 100 }
const pairs = <T extends string>(names: Record<T, string>) => Object.entries(names) as [T, string][]
const keyOf = (value: unknown) => JSON.stringify(value)

type SwatchProps = {
  book: Book
  sessionId: string
  name: string
  background: Background | null
  isChosen: boolean
  onChoose: () => void
  onDrag: (event: DragEvent) => void
}

function Swatch({ book, sessionId, name, background, isChosen, onChoose, onDrag }: SwatchProps) {
  const [page, setPage] = useState<Page>(() => ({
    ...blankPage(),
    id: `swatch ${name}`,
    numberHidden: true,
    order: 0,
    background,
  }))
  if (keyOf(page.background) !== keyOf(background)) setPage({ ...page, background })
  const { spec, theme } = book
  const make = useCallback(
    (): Scene => ({
      book: { ...sampleBook(spec, []), theme, pages: [page] },
      spread: { left: null, right: page },
    }),
    [spec, theme, page],
  )
  return (
    <button
      type="button"
      className="design-card"
      aria-pressed={isChosen}
      aria-label={name}
      title={name}
      draggable
      onDragStart={onDrag}
      onClick={onChoose}
    >
      <ScenePicture
        make={make}
        sessionId={sessionId}
        shape={spec.trim.width / spec.trim.height}
        size="strip"
      />
    </button>
  )
}

export function BackgroundsPanel({ desk }: { desk: Desk }) {
  const { book, page, spread, sessionId, readOnly, commit, tell } = desk
  const [scope, setScope] = useState<Scope>('page')
  const [part, setPart] = useState<Part>('sheet')
  const [isAcross, setAcross] = useState(true)
  const isCover = page.kind === 'cover'
  const pages = spreadPages(spread)
  const isPair = pages.length === 2
  const wanted = scope === 'both' && !isPair ? 'page' : scope
  const targetsFor = (on: Page) =>
    (isCover
      ? [book.cover]
      : wanted === 'all'
        ? book.pages
        : wanted === 'both'
          ? pages
          : [on]
    ).filter(({ locked }) => !locked)
  const targets = targetsFor(page)
  const now = page.background
  const shown = now ?? book.theme?.background ?? { kind: 'color', color: paper }
  const themeColors = book.theme?.colors ?? []
  const colors = [
    ...new Map([paper, ...themeColors, ink].map((color) => [keyOf(color), color])).values(),
  ]
  const patternColors = [themeColors[0] ?? paper, themeColors[3] ?? ink]
  const photos = Object.values(book.photos).filter(({ hidden }) => !hidden)

  const put = (make: (target: Page) => Background | null, slide?: string, on = page) => {
    const painted = targetsFor(on)
    if (!painted.length) tell(text.locked)
    const commands = painted.map((target): Command => ({
      type: 'changePage',
      pageId: target.id,
      values: { background: make(target) },
    }))
    const isAll = wanted === 'all' && !isCover
    commit(
      commands,
      isAll ? text.steps.backgroundAll : text.steps.background,
      slide ? sliding(slide) : {},
    )
    if (isAll && !slide) tell(text.allDone(painted.length))
  }
  const paint = (background: Background | null, slide?: string, on = page) => {
    if (isCover && part !== 'sheet' && background?.kind !== 'pattern') {
      commit(paintPanel(book, part, background), text.steps.background, slide ? sliding(slide) : {})
    } else put(() => background, slide, on)
  }
  const usePhoto = (photo: Photo, on = page) => {
    const fade = shown.kind === 'photo' ? shown.fade : 0
    const plain = { kind: 'photo', photoId: photo.id, fade } as const
    if (isCover) paint({ ...plain, crop: backgroundCrop(book, page, photo) })
    else
      put(
        (target) => ({
          ...plain,
          crop: backgroundCrop(book, target, photo, wanted === 'both' && isAcross),
        }),
        undefined,
        on,
      )
  }
  const pageOf = (pageId: string) => pages.find(({ id }) => id === pageId) ?? page
  const uses = (background: Background | null) => ({
    onChoose: () => paint(background),
    onDrag: (event: DragEvent) =>
      dragUse(event, (pageId) => paint(background, undefined, pageOf(pageId))),
  })
  const setFade = (fade: number) =>
    put(({ background }) => {
      const old = background?.kind === 'photo' ? background : (shown as PhotoBackground)
      return { ...old, fade }
    }, `fade ${wanted} ${page.id}`)

  const isAcrossOffered = wanted === 'both' && !isCover
  const canFade = now?.kind === 'photo' && (!isCover || part === 'sheet')

  return (
    <fieldset className="shelf-row" disabled={readOnly || !targets.length}>
      <div className="shelf-lead">
        {isCover ? (
          <Select
            label={text.backgroundFor}
            value={part}
            options={pairs(text.coverScopes)}
            onChange={setPart}
          />
        ) : (
          <Select
            label={text.backgroundFor}
            value={wanted}
            options={pairs(text.scopes).filter(([key]) => isPair || key !== 'both')}
            onChange={setScope}
          />
        )}
        {targets.length ? (
          <div>
            <ColorField
              label={text.ownColor}
              color={shown.kind === 'color' ? shown.color : paper}
              onChange={(color) => paint({ kind: 'color', color }, `background ${page.id}`)}
            />
            {(isAcrossOffered || canFade) && (
              <Flyout icon={SlidersHorizontal} label={text.photoOptions} words={text.photoOptions}>
                {isAcrossOffered && (
                  <Switch label={text.across} checked={isAcross} onChange={setAcross} />
                )}
                {canFade && (
                  <Slider
                    label={text.fade}
                    min={0}
                    max={0.95}
                    step={0.05}
                    value={now.fade}
                    show={text.percent}
                    onChange={setFade}
                  />
                )}
              </Flyout>
            )}
          </div>
        ) : (
          <p className="hint">{text.locked}</p>
        )}
      </div>
      <div className="shelf-scroll">
        <section aria-label={text.colors} className="shelf-group">
          <h2>{text.colors}</h2>
          <Swatch
            book={book}
            sessionId={sessionId}
            name={
              isCover && part !== 'sheet'
                ? text.nothing
                : book.theme
                  ? text.fromTheme
                  : text.nothing
            }
            background={null}
            isChosen={now === null}
            {...uses(null)}
          />
          {colors.map((color, index) => (
            <Swatch
              key={keyOf(color)}
              book={book}
              sessionId={sessionId}
              name={text.colorNumber(index + 1)}
              background={{ kind: 'color', color }}
              isChosen={now?.kind === 'color' && keyOf(now.color) === keyOf(color)}
              {...uses({ kind: 'color', color })}
            />
          ))}
        </section>
        {(!isCover || part === 'sheet') && (
          <section aria-label={text.patterns} className="shelf-group">
            <h2>{text.patterns}</h2>
            {patternNames.map((pattern) => (
              <Swatch
                key={pattern}
                book={book}
                sessionId={sessionId}
                name={text.patternNames[pattern] ?? pattern}
                background={{ kind: 'pattern', pattern, colors: patternColors }}
                isChosen={now?.kind === 'pattern' && now.pattern === pattern}
                {...uses({ kind: 'pattern', pattern, colors: patternColors })}
              />
            ))}
          </section>
        )}
        {photos.length > 0 && (
          <section aria-label={text.photo} className="shelf-group">
            <h2>{text.photo}</h2>
            {photos.map((photo) => (
              <button
                key={photo.id}
                type="button"
                className="design-card"
                aria-label={photo.name}
                title={photo.name}
                aria-pressed={now?.kind === 'photo' && now.photoId === photo.id}
                draggable
                onDragStart={(event) => dragUse(event, (pageId) => usePhoto(photo, pageOf(pageId)))}
                onClick={() => usePhoto(photo)}
              >
                <img
                  alt=""
                  loading="lazy"
                  draggable={false}
                  src={photoAddress(sessionId, photo, 'thumbnail')}
                />
              </button>
            ))}
          </section>
        )}
      </div>
    </fieldset>
  )
}
