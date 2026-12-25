import { type Book, type Command, type Id, insidesOf } from '@photobook/core'
import { boxHolding } from '@photobook/render'
import { type FindOptions, findText, replaceMatches, type TextMatch } from '@photobook/text'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { type KeyboardEvent, useMemo, useState } from 'react'
import { areFontsReady, fonts } from '../../fonts.ts'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { IconButton } from '../../ui/IconButton.tsx'
import { Switch } from '../../ui/Switch.tsx'
import { Section } from '../Section.tsx'
import { focusNow, scrollNear } from './elements.ts'
import { pageName } from '../text.ts'
import { words } from './words.ts'
import './text.css'

type Props = {
  book: Book
  onShow: (match: TextMatch) => void
  onReplace: (commands: Command[], name: string) => Book
  onClose: () => void
}

const most = 200
const search = (book: Book, wanted: string, options: FindOptions) =>
  findText(book, wanted, options, (storyId, position) =>
    areFontsReady(book) ? boxHolding(book, storyId, position, fonts) : null,
  )
const withoutFields = (part: string) => part.replaceAll('\ufffc', '…')

export function FindPanel({ book, onShow, onReplace, onClose }: Props) {
  const [wanted, setWanted] = useState('')
  const [replacement, setReplacement] = useState('')
  const [options, setOptions] = useState({ matchCase: false, wholeWords: false })
  const [at, setAt] = useState<number | null>(null)
  const matches = useMemo(() => search(book, wanted, options), [book, wanted, options])
  const index = at !== null && at < matches.length ? at : null
  const current = index === null ? undefined : matches[index]
  const free = matches.filter(({ locked }) => !locked)

  function show(next: number, among = matches) {
    const match = among[next]
    setAt(match ? next : null)
    if (match) onShow(match)
  }
  function step(by: -1 | 1) {
    if (!matches.length) return
    const start = by > 0 ? -1 : 0
    show(((index ?? start) + by + matches.length) % matches.length)
  }
  function press(event: KeyboardEvent) {
    if (event.key === 'Enter') step(event.shiftKey ? -1 : 1)
    if (event.key === 'Escape') onClose()
  }
  function replaceOne() {
    if (!current || index === null) {
      step(1)
      return
    }
    const commands = replaceMatches(book, [current], replacement)
    const left = search(onReplace(commands, words.steps.replace), wanted, options)
    show(left.length ? (index + left.length - matches.length + 1) % left.length : 0, left)
  }

  const pageNames = new Map<Id, string>([
    [book.cover.id, words.cover],
    ...book.pages.map(({ id, order }): [Id, string] => [id, words.onPage(order + 1)]),
    ...insidesOf(book).map((page): [Id, string] => [page.id, pageName(page)]),
  ])
  return (
    <search>
      <Section title={words.find}>
        <Field
          label={words.findWhat}
          value={wanted}
          ref={focusNow}
          onKeyDown={press}
          onChange={(event) => {
            setWanted(event.target.value)
            setAt(null)
          }}
        />
        <Field
          label={words.replaceWith}
          value={replacement}
          onKeyDown={press}
          onChange={(event) => setReplacement(event.target.value)}
        />
        <Switch
          label={words.matchCase}
          checked={options.matchCase}
          onChange={(matchCase) => setOptions({ ...options, matchCase })}
        />
        <Switch
          label={words.wholeWords}
          checked={options.wholeWords}
          onChange={(wholeWords) => setOptions({ ...options, wholeWords })}
        />
        <div className="buttons">
          <IconButton
            icon={ChevronUp}
            label={words.previous}
            disabled={!matches.length}
            onClick={() => step(-1)}
          />
          <IconButton
            icon={ChevronDown}
            label={words.next}
            disabled={!matches.length}
            onClick={() => step(1)}
          />
          <output>
            {wanted && (matches.length ? words.matches(matches.length, index) : words.noMatches)}
          </output>
          <span className="space" />
          <IconButton icon={X} label={words.closeFind} onClick={onClose} />
        </div>
        <div className="buttons">
          <Button disabled={!free.length || current?.locked === true} onClick={replaceOne}>
            {words.replace}
          </Button>
          <Button
            disabled={!free.length}
            onClick={() => {
              onReplace(replaceMatches(book, matches, replacement), words.steps.replaceAll)
              setAt(null)
            }}
          >
            {words.replaceAll}
          </Button>
        </div>
        {free.length < matches.length && <p className="hint">{words.lockedMatches}</p>}
        <ul className="match-list">
          {matches.slice(0, most).map((match, each) => (
            <li key={each}>
              {match.pageId !== matches[each - 1]?.pageId && <h3>{pageNames.get(match.pageId)}</h3>}
              <button
                type="button"
                ref={each === index ? scrollNear : undefined}
                aria-current={each === index || undefined}
                onClick={() => show(each)}
              >
                <span>
                  {withoutFields(match.before)}
                  <strong>{match.found}</strong>
                  {withoutFields(match.after)}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {matches.length > most && (
          <p className="hint">{words.moreMatches(matches.length - most)}</p>
        )}
      </Section>
    </search>
  )
}
