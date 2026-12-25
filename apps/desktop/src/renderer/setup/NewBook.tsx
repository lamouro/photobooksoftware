import {
  type Book,
  type BookSize,
  bookSizes,
  type CoverType,
  createEditor,
  duplicateProfile,
  fitChoices,
  makeSpec,
  newId,
  pageLimits,
  type Paper,
  papersFor,
  readProfile,
  type SizeId,
  sizeOf,
  type Theme,
  writeMeasure,
  writeProfile,
} from '@photobook/core'
import { applyTheme, layouts, themes } from '@photobook/layouts'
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

type Start = keyof typeof text.starts
type Choices = {
  size: SizeId
  cover: CoverType
  paper: Paper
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
  cover: 'softcover',
  paper: 'standard',
  start: 'draft',
  title: '',
  profileId: 'blurb-style',
  themeId: 'plain-paper',
}
const kept = { choices: firstChoices }
const largest = Math.max(...bookSizes.flatMap(({ trim }) => [trim.width, trim.height]))

const noPhotos: Book['photos'] = {}

async function withTheme(opened: OpenedBook, theme: Theme): Promise<OpenedBook> {
  const editor = createEditor(opened.book, (change) => window.books.save(opened.sessionId, change))
  editor.edit(applyTheme(opened.book, theme, layouts))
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

const Shape = ({ trim: { width, height } }: BookSize) => (
  <svg aria-hidden viewBox={`0 0 ${largest} ${largest}`} className="size-shape">
    <rect y={largest - height} width={width} height={height} />
  </svg>
)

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
  const { size, cover, paper, start, profileId } = choices
  const spec = useMemo(() => {
    const all = allProfiles(saved)
    const chosen = all.find((item) => item.id === profileId) ?? all[0]!
    return makeSpec({ size, cover, paper, profile: chosen })
  }, [size, cover, paper, saved, profileId])
  const { profile } = spec
  const { least, most } = pageLimits(spec)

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
      const opened = start === 'theme' && theme ? await withTheme(reply, theme) : reply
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
            <div className="choices sizes" role="radiogroup" aria-labelledby={`${id}-size`}>
              {bookSizes.map((item) => (
                <Choice
                  key={item.id}
                  group={`${id}-size`}
                  isChosen={item.id === size}
                  name={item.name}
                  details={`${text.prints(writeMeasure(item.trim.width, 'in'), writeMeasure(item.trim.height, 'in'))}, ${writeMeasure(item.trim.width, 'cm')} × ${writeMeasure(item.trim.height, 'cm')}`}
                  picture={<Shape {...item} />}
                  onChoose={() => choose({ size: item.id })}
                />
              ))}
            </div>
          </li>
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
              {papersFor(cover).map((item) => (
                <Choice
                  key={item}
                  group={`${id}-paper`}
                  isChosen={item === paper}
                  name={text.papers[item]}
                  onChoose={() => choose({ paper: item })}
                />
              ))}
            </div>
            <p>{text.limits(least, most)}</p>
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
                  details={text.starts[item][1]}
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
          pages={least}
          units={units}
          onClose={() => setMeasuring(false)}
          onSave={(next) => {
            keepProfile({ ...next, measuredFor: { size, cover } })
            setMeasuring(false)
          }}
        />
      )}
    </div>
  )
}
