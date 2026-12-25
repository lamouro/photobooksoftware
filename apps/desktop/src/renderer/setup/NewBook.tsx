import {
  applyCommands,
  type Command,
  type Book,
  type BookSize,
  bookSizes,
  type CoverType,
  createEditor,
  duplicateProfile,
  fitChoices,
  type Inside,
  inSteps,
  isTrade,
  otherSizes,
  makeSpec,
  newId,
  pageLimits,
  pageStep,
  type Paper,
  papersFor,
  readProfile,
  type SizeId,
  sizeOf,
  tradeSizes,
  wallSides,
  writeMeasure,
  writeProfile,
} from '@photobook/core'
import { applyTheme, layOut, layouts, magazineLayouts, themes } from '@photobook/layouts'
import { type ChangeEvent, type ReactNode, useId, useMemo, useRef, useState } from 'react'
import type { OpenedBook } from '../../shared/books.ts'
import type { Settings } from '../../shared/settings.ts'
import { rememberTheme, useSavedThemes } from '../editor/design/saved.ts'
import { ThemeCards } from '../editor/design/ThemeCards.tsx'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Field } from '../ui/Field.tsx'
import { Select } from '../ui/Select.tsx'
import './NewBook.css'
import { PrinterDialog } from './PrinterDialog.tsx'
import { allProfiles, savedProfiles, saveProfile } from './profiles.ts'
import { text } from './text.ts'
import { WallSize } from './WallSize.tsx'

type Start = keyof typeof text.starts
type Choices = {
  size: SizeId
  trim: BookSize['trim']
  cover: CoverType
  paper: Paper
  inside: Inside
  start: Start
  title: string
  profileId: string
  themeId: string
}
type Props = {
  units: Settings['units']
  onBack: () => void
  onCreated: (opened: OpenedBook, start: Start) => void
}

const firstChoices: Choices = {
  size: '8x10',
  trim: sizeOf('wall').trim,
  cover: 'softcover',
  paper: 'standard',
  inside: 'color',
  start: 'draft',
  title: '',
  profileId: 'blurb-style',
  themeId: 'plain-paper',
}
const kept = { choices: firstChoices }
const largest = Math.max(...bookSizes.flatMap(({ trim }) => [trim.width, trim.height]))

const sizeGroups: { name: string; label: string; sizes: BookSize[] }[] = [
  { name: text.photoBooks, label: text.size, sizes: bookSizes },
  { name: text.tradeBooks, label: text.tradeBooks, sizes: tradeSizes },
  { name: text.otherFormats, label: text.otherFormats, sizes: otherSizes },
]
const noPhotos: Book['photos'] = {}

async function edited(opened: OpenedBook, commands: Command[]): Promise<OpenedBook> {
  const editor = createEditor(opened.book, (change) => window.books.save(opened.sessionId, change))
  editor.edit(commands)
  await editor.flush()
  return { ...opened, book: editor.state().history.book }
}

type ChoiceProps = {
  group: string
  isChosen: boolean
  name: string
  details?: string
  picture?: ReactNode
  onChoose: () => void
}

function Choice({ group, isChosen, name, details, picture, onChoose }: ChoiceProps) {
  return (
    <label className="choice">
      <input type="radio" name={group} checked={isChosen} onChange={onChoose} />
      {picture}
      <span className="choice-name">{name}</span>
      {details && <span className="choice-details">{details}</span>}
    </label>
  )
}

const roomFor = (height: number) => Math.max(largest, height)
const Shape = ({ trim: { width, height } }: BookSize) => (
  <svg aria-hidden viewBox={`0 0 ${roomFor(height)} ${roomFor(height)}`} className="size-shape">
    <rect y={roomFor(height) - height} width={width} height={height} />
  </svg>
)
const sides = [wallSides.least, wallSides.most].map((side) => `${side} in`) as [string, string]
const detailsOf = ({ id, trim: { width, height } }: BookSize) =>
  id === 'wall'
    ? text.wallSizes(...sides)
    : `${text.prints(writeMeasure(width, 'in'), writeMeasure(height, 'in'))}, ${writeMeasure(width, 'cm')} × ${writeMeasure(height, 'cm')}`

export function NewBook({ units, onBack, onCreated }: Props) {
  const [choices, setChoices] = useState(kept.choices)
  const [saved, setSaved] = useState(savedProfiles)
  const [isMeasuring, setMeasuring] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [isCreating, setCreating] = useState(false)
  const everyTheme = [...themes, ...useSavedThemes()]
  const file = useRef<HTMLInputElement>(null)
  const id = useId()

  const profiles = allProfiles(saved)
  const { size, trim, cover, paper, inside, profileId } = choices
  const isWall = size === 'wall'
  const start = isWall ? 'blank' : choices.start
  const spec = useMemo(() => {
    const all = allProfiles(saved)
    const chosen = all.find((item) => item.id === profileId) ?? all[0]!
    return makeSpec({ size, trim, cover, paper, inside, profile: chosen })
  }, [size, trim, cover, paper, inside, saved, profileId])
  const { profile } = spec
  const { least, most } = pageLimits(spec)
  const first = inSteps(spec, least)

  const choose = (values: Partial<Choices>) => {
    kept.choices = fitChoices({ ...choices, ...values })
    setChoices(kept.choices)
  }
  const keepProfile = (next: typeof profile) => {
    setSaved(saveProfile(saved, next))
    choose({ profileId: next.id })
  }

  async function create() {
    setProblem(null)
    setCreating(true)
    const reply = await window.books
      .create({ spec, title: choices.title, author: '' })
      .catch(() => null)
    const theme = everyTheme.find((item) => item.id === choices.themeId)
    if (reply?.opened) {
      const book = reply.book
      const themed = start === 'theme' && theme ? applyTheme(book, theme, layouts) : []
      const masthead = book.issue && magazineLayouts.find(({ kind }) => kind === 'cover')
      const commands = [
        ...themed,
        ...(masthead
          ? layOut(themed.length ? applyCommands(book, themed) : book, book.cover.id, masthead)
          : []),
      ]
      const opened = commands.length ? await edited(reply, commands) : reply
      if (start === 'theme' && theme) rememberTheme(theme.id)
      kept.choices = firstChoices
      onCreated(opened, start)
    } else setProblem(reply?.reason === 'full' ? text.full : text.failed)
    setCreating(false)
  }

  function exportProfile() {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([writeProfile(profile)], { type: 'application/json' }))
    link.download = `${profile.name}.json`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  async function importProfile({ target }: ChangeEvent<HTMLInputElement>) {
    const found = readProfile((await target.files?.[0]?.text()) ?? '')
    target.value = ''
    setProblem(found ? null : text.badProfile)
    if (found) keepProfile({ ...found, id: newId() })
  }

  return (
    <div className="new-book">
      <main>
        <h1>{text.title}</h1>
        <Field
          label={text.bookTitle}
          placeholder={text.untitled}
          value={choices.title}
          maxLength={200}
          onChange={({ target }) => choose({ title: target.value })}
        />
        <ol>
          <li aria-labelledby={`${id}-size`}>
            <h2 id={`${id}-size`}>{text.size}</h2>
            <p>{text.sizeHelp}</p>
            {sizeGroups.map(({ name, label, sizes }) => (
              <div key={name} className="choices sizes" role="radiogroup" aria-label={label}>
                <h3>{name}</h3>
                {sizes.map((item) => (
                  <Choice
                    key={item.id}
                    group={`${id}-size`}
                    isChosen={item.id === size}
                    name={item.name}
                    details={detailsOf(item)}
                    picture={<Shape {...item} />}
                    onChoose={() => choose({ size: item.id })}
                  />
                ))}
              </div>
            ))}
            {isWall && (
              <WallSize trim={trim} units={units} onChange={(next) => choose({ trim: next })} />
            )}
          </li>
          {!isWall && (
            <>
              <li aria-labelledby={`${id}-cover`}>
                <h2 id={`${id}-cover`}>{text.coverAndPaper}</h2>
                <div className="choices covers" role="radiogroup" aria-label={text.cover}>
                  {sizeOf(size).covers.map((item) => (
                    <Choice
                      key={item}
                      group={`${id}-cover`}
                      isChosen={item === cover}
                      name={text.covers[item]}
                      onChoose={() => choose({ cover: item })}
                    />
                  ))}
                </div>
                <div className="choices covers" role="radiogroup" aria-label={text.paper}>
                  {papersFor(cover, size).map((item) => (
                    <Choice
                      key={item}
                      group={`${id}-paper`}
                      isChosen={item === paper}
                      name={text.papers[item]}
                      onChoose={() => choose({ paper: item })}
                    />
                  ))}
                </div>
                {isTrade(size) && (
                  <div className="choices covers" role="radiogroup" aria-label={text.inside}>
                    {(Object.keys(text.insides) as Inside[]).map((item) => (
                      <Choice
                        key={item}
                        group={`${id}-inside`}
                        isChosen={item === inside}
                        name={text.insides[item]}
                        onChoose={() => choose({ inside: item })}
                      />
                    ))}
                  </div>
                )}
                <p>{text.limits(least, most, pageStep(spec))}</p>
              </li>
              <li aria-labelledby={`${id}-start`}>
                <h2 id={`${id}-start`}>{text.start}</h2>
                <div className="choices starts" role="radiogroup" aria-labelledby={`${id}-start`}>
                  {(Object.keys(text.starts) as Start[]).map((item) => (
                    <Choice
                      key={item}
                      group={`${id}-start`}
                      isChosen={item === start}
                      name={text.starts[item][0]}
                      details={item === 'blank' ? text.blankPages(first) : text.starts[item][1]}
                      onChoose={() => choose({ start: item })}
                    />
                  ))}
                </div>
                {start === 'theme' && (
                  <ThemeCards
                    label={text.theme}
                    spec={spec}
                    photos={noPhotos}
                    sessionId=""
                    themes={everyTheme}
                    chosen={choices.themeId}
                    onChoose={({ id: themeId }) => choose({ themeId })}
                  />
                )}
              </li>
            </>
          )}
        </ol>
        <section className="printer" aria-label={text.printer}>
          <Select
            label={text.profile}
            value={profile.id}
            options={profiles.map((item) => [item.id, item.name])}
            onChange={(next) => choose({ profileId: next })}
          />
          <Button onClick={() => setMeasuring(true)}>{text.measurements}</Button>
          <Button kind="quiet" onClick={() => keepProfile(duplicateProfile(profile))}>
            {text.duplicate}
          </Button>
          <Button kind="quiet" onClick={exportProfile}>
            {text.exportProfile}
          </Button>
          <Button kind="quiet" onClick={() => file.current?.click()}>
            {text.importProfile}
          </Button>
          <input
            ref={file}
            hidden
            type="file"
            accept=".json"
            onChange={(event) => void importProfile(event)}
          />
        </section>
      </main>
      {problem && <Banner kind="bad" message={problem} />}
      <footer>
        <Button onClick={onBack}>{text.back}</Button>
        <Button kind="primary" disabled={isCreating} onClick={() => void create()}>
          {isCreating ? text.creating : text.create}
        </Button>
      </footer>
      {isMeasuring && (
        <PrinterDialog
          spec={spec}
          pages={first}
          units={units}
          onClose={() => setMeasuring(false)}
          onSave={(next) => {
            keepProfile(next)
            setMeasuring(false)
          }}
        />
      )}
    </div>
  )
}
