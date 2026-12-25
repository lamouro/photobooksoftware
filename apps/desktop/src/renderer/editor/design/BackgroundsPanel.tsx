import {
  type Background,
  blankPage,
  bleedBox,
  type Book,
  type Color,
  type Command,
  type Page,
  pageSheet,
  type Photo,
  sideOf,
  spreadPages,
} from '@photobook/core'
import { firstCrop, paintPanel, partCrop } from '@photobook/layouts'
import { patternNames } from '@photobook/render'
import { useCallback, useState } from 'react'
import { photoAddress } from '../../book/address.ts'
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

function acrossCrop(book: Book, pages: Page[], page: Page, photo: Photo) {
  const { trim } = book.spec
  const [left, right] = pages.map((item) => {
    const box = bleedBox(pageSheet(book, item))
    return sideOf(book, item) === 'left' ? box : { ...box, x: box.x + trim.width }
  })
  if (!left || !right) return firstCrop(photo)
  const whole = { ...left, width: right.x + right.width - left.x }
  return partCrop(photo, whole, page === pages[0] ? left : right, firstCrop(photo))
}

type SwatchProps = {
  book: Book
  sessionId: string
  name: string
  background: Background | null
  isChosen: boolean
  onChoose: () => void
}

function Swatch({ book, sessionId, name, background, isChosen, onChoose }: SwatchProps) {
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
      onClick={onChoose}
    >
      <ScenePicture make={make} sessionId={sessionId} shape={spec.trim.width / spec.trim.height} />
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
  const targets = (
    isCover ? [book.cover] : wanted === 'all' ? book.pages : wanted === 'both' ? pages : [page]
  ).filter(({ locked }) => !locked)
  const now = page.background
  const shown = now ?? book.theme?.background ?? { kind: 'color', color: paper }
  const themeColors = book.theme?.colors ?? []
  const colors = [
    ...new Map([paper, ...themeColors, ink].map((color) => [keyOf(color), color])).values(),
  ]
  const patternColors = [themeColors[0] ?? paper, themeColors[3] ?? ink]
  const photos = Object.values(book.photos).filter(({ hidden }) => !hidden)

  const put = (make: (target: Page) => Background | null, slide?: string) => {
    const commands = targets.map((target): Command => ({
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
    if (isAll && !slide) tell(text.allDone(targets.length))
  }
  const paint = (background: Background | null, slide?: string) => {
    if (isCover && part !== 'sheet' && background?.kind !== 'pattern') {
      commit(paintPanel(book, part, background), text.steps.background, slide ? sliding(slide) : {})
    } else put(() => background, slide)
  }
  const usePhoto = (photo: Photo) => {
    const fade = shown.kind === 'photo' ? shown.fade : 0
    const plain = { kind: 'photo', photoId: photo.id, fade } as const
    if (isCover) paint({ ...plain, crop: firstCrop(photo) })
    else
      put((target) => ({
        ...plain,
        crop:
          wanted === 'both' && isAcross ? acrossCrop(book, pages, target, photo) : firstCrop(photo),
      }))
  }
  const setFade = (fade: number) =>
    put(({ background }) => {
      const old = background?.kind === 'photo' ? background : (shown as PhotoBackground)
      return { ...old, fade }
    }, `fade ${wanted} ${page.id}`)

  return (
    <fieldset className="design-panel page-settings" disabled={readOnly || !targets.length}>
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
      {!targets.length && <p className="hint">{text.locked}</p>}
      <section aria-label={text.colors}>
        <h3>{text.colors}</h3>
        <div className="design-cards swatches">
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
            onChoose={() => paint(null)}
          />
          {colors.map((color, index) => (
            <Swatch
              key={keyOf(color)}
              book={book}
              sessionId={sessionId}
              name={text.colorNumber(index + 1)}
              background={{ kind: 'color', color }}
              isChosen={now?.kind === 'color' && keyOf(now.color) === keyOf(color)}
              onChoose={() => paint({ kind: 'color', color })}
            />
          ))}
        </div>
        <ColorField
          label={text.ownColor}
          color={shown.kind === 'color' ? shown.color : paper}
          onChange={(color) => paint({ kind: 'color', color }, `background ${page.id}`)}
        />
      </section>
      {(!isCover || part === 'sheet') && (
        <section aria-label={text.patterns}>
          <h3>{text.patterns}</h3>
          <div className="design-cards swatches">
            {patternNames.map((pattern) => (
              <Swatch
                key={pattern}
                book={book}
                sessionId={sessionId}
                name={text.patternNames[pattern] ?? pattern}
                background={{ kind: 'pattern', pattern, colors: patternColors }}
                isChosen={now?.kind === 'pattern' && now.pattern === pattern}
                onChoose={() => paint({ kind: 'pattern', pattern, colors: patternColors })}
              />
            ))}
          </div>
        </section>
      )}
      <section aria-label={text.photo}>
        <h3>{text.photo}</h3>
        {wanted === 'both' && !isCover && (
          <Switch label={text.across} checked={isAcross} onChange={setAcross} />
        )}
        {now?.kind === 'photo' && (!isCover || part === 'sheet') && (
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
        <p className="hint">{text.photoHelp}</p>
        <div className="photo-choices">
          {photos.map((photo) => (
            <button
              key={photo.id}
              type="button"
              aria-label={photo.name}
              title={photo.name}
              aria-pressed={now?.kind === 'photo' && now.photoId === photo.id}
              onClick={() => usePhoto(photo)}
            >
              <img alt="" loading="lazy" src={photoAddress(sessionId, photo, 'thumbnail')} />
            </button>
          ))}
        </div>
      </section>
    </fieldset>
  )
}
