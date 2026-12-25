import {
  type BookSize,
  bookSizes,
  type CoverType,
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
  writeMeasure,
  writeProfile,
} from '@photobook/core'
import { type ChangeEvent, type ReactNode, useId, useRef, useState } from 'react'
import type { OpenedBook } from '../../shared/books.ts'
import { type EditorSettings, plainSettings } from '../editor/settings.ts'
import { Banner } from '../editor/ui/Banner.tsx'
import { Button } from '../editor/ui/Button.tsx'
import { Field } from '../editor/ui/Field.tsx'
import { Select } from '../editor/ui/Select.tsx'
import './NewBook.css'
import { PrinterDialog } from './PrinterDialog.tsx'
import { allProfiles, savedProfiles, saveProfile } from './profiles.ts'
import { text } from './text.ts'

export type Start = keyof typeof text.starts
type Choices = {
  size: SizeId
  cover: CoverType
  paper: Paper
  start: Start
  title: string
  profileId: string
}
type Props = {
  units?: EditorSettings['units']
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
}
const kept = { choices: firstChoices }
const largest = Math.max(...bookSizes.flatMap(({ trim }) => [trim.width, trim.height]))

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

export function NewBook({ units = plainSettings.units, onBack, onCreated }: Props) {
  const [choices, setChoices] = useState(kept.choices)
  const [saved, setSaved] = useState(savedProfiles)
  const [isMeasuring, setMeasuring] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [isCreating, setCreating] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const id = useId()

  const profiles = allProfiles(saved)
  const profile = profiles.find((item) => item.id === choices.profileId) ?? profiles[0]!
  const { size, cover, paper, start } = choices
  const spec = makeSpec({ size, cover, paper, profile })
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
    setCreating(false)
    if (reply?.opened) {
      kept.choices = firstChoices
      onCreated(reply, start)
    } else setProblem(reply?.reason === 'full' ? text.full : text.failed)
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
          </li>
        </ol>
        <section className="printer" aria-label={text.printer}>
          <Select
            label={text.profile}
            value={profile.id}
            options={profiles.map((item) => [item.id, item.name])}
            onChange={(profileId) => choose({ profileId })}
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
            keepProfile(next)
            setMeasuring(false)
          }}
        />
      )}
    </div>
  )
}
