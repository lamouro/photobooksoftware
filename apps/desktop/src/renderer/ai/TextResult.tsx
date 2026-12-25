import { useEffect, useState } from 'react'
import type { Book } from '@photobook/core'
import { changesBetween, type TextChange } from '@photobook/ai'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { longestFitting, type TextTarget, textOf } from './tasks.ts'
import { words } from './words.ts'

type Props = {
  book: Book
  target: TextTarget
  versions: string[][]
  mustFit: boolean
  readOnly: boolean
  onAccept: (changes: TextChange[][]) => void
}
type Found = { version: string[]; fits: boolean }

const keyOf = (paragraph: number, change: number) => `${paragraph} ${change}`

function Paragraph(props: {
  text: string
  changes: TextChange[]
  isOff: (change: number) => boolean
  onPress: ((change: number) => void) | null
}) {
  const { text, changes, isOff, onPress } = props
  const starts = [0, ...changes.map(({ to }) => to)]
  return (
    <p className="ai-text">
      {changes.map((change, index) => {
        const marked = (
          <>
            {change.to > change.from && (
              <del>
                <span className="ai-hidden">{words.removed} </span>
                {text.slice(change.from, change.to)}
              </del>
            )}
            {change.text && (
              <ins>
                <span className="ai-hidden"> {words.added} </span>
                {change.text}
              </ins>
            )}
          </>
        )
        return (
          <span key={index}>
            {text.slice(starts[index], change.from)}
            {onPress ? (
              <button
                type="button"
                className="ai-change"
                aria-pressed={!isOff(index)}
                onClick={() => onPress(index)}
              >
                {marked}
              </button>
            ) : (
              marked
            )}
          </span>
        )
      })}
      {text.slice(starts.at(-1))}
    </p>
  )
}

export function TextResult({ book, target, versions, mustFit, readOnly, onAccept }: Props) {
  const [fitting, setFitting] = useState<Found | null>(null)
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const { paragraphs } = target
  const isMoved = textOf(book, target.selection).join('\n') !== paragraphs.join('\n')
  const found = mustFit ? fitting : { version: versions[0] ?? paragraphs, fits: true }

  useEffect(() => {
    let isGone = false
    if (mustFit && !isMoved) {
      void longestFitting(book, target, versions).then((next) => {
        if (!isGone) setFitting(next)
      })
    }
    return () => {
      isGone = true
    }
  }, [book, target, versions, mustFit, isMoved])

  const changes =
    found && paragraphs.map((text, index) => changesBetween(text, found.version[index] ?? text))
  if (isMoved) return <Banner kind="info" message={words.textMoved} />
  if (!found || !changes) return null
  if (!changes.flat().length) return <Banner kind="good" message={words.noChanges} />

  const kept = changes.map((list, paragraph) =>
    list.filter((_change, index) => !off.has(keyOf(paragraph, index))),
  )
  const press = (key: string) =>
    setOff((old) => {
      const next = new Set(old)
      if (!next.delete(key)) next.add(key)
      return next
    })
  return (
    <div className="ai-group">
      {mustFit && (
        <Banner
          kind={found.fits ? 'good' : 'warn'}
          message={found.fits ? words.fits : words.notFits}
        />
      )}
      {paragraphs.map((text, paragraph) => (
        <Paragraph
          key={paragraph}
          text={text}
          changes={changes[paragraph] ?? []}
          isOff={(index) => off.has(keyOf(paragraph, index))}
          onPress={mustFit ? null : (index) => press(keyOf(paragraph, index))}
        />
      ))}
      {!mustFit && <p className="ai-help">{words.changesHelp}</p>}
      <div className="ai-row">
        <Button
          kind="primary"
          disabled={readOnly || !kept.flat().length}
          onClick={() => onAccept(kept)}
        >
          {words.accept}
        </Button>
      </div>
    </div>
  )
}
