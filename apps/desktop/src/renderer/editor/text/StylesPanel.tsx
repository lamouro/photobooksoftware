import { type Book, type Command, type Id, startingStyles, type TextStyle } from '@photobook/core'
import { ArrowLeft } from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Section } from '../Section.tsx'
import { focusNow } from './elements.ts'
import { ParagraphFields, TextFields } from './LookFields.tsx'
import type { Commit } from './useTyping.ts'
import { words } from './words.ts'
import './text.css'

type Props = { book: Book; precise: boolean; onCommit: Commit }

const fixed = new Set(startingStyles().map(({ id }) => id))

export function StylesPanel({ book, precise, onCommit }: Props) {
  const [chosen, setChosen] = useState<Id | null>(null)
  const style = chosen ? book.styles[chosen] : undefined
  const styles = Object.values(book.styles)

  if (!style) {
    return (
      <div className="text-styles">
        <Section title={words.stylesTab}>
          <p className="hint">{words.stylesHelp}</p>
          <ul className="style-list">
            {styles.map(({ id, name, text: { family, size } }) => (
              <li key={id}>
                <button type="button" onClick={() => setChosen(id)}>
                  <strong>{name}</strong>
                  <span className="hint">{words.styleSample(family, size)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    )
  }

  const change = (values: Partial<TextStyle>, slide?: string) => {
    const command: Command = { type: 'putStyles', styles: [{ ...style, ...values }] }
    const merge = slide && { key: `${slide} ${style.id}`, pause: 1000 }
    onCommit([command], words.steps.style, merge ? { merge } : {})
  }
  return (
    <div className="text-styles">
      <Section title={style.name}>
        <Button kind="quiet" ref={focusNow} onClick={() => setChosen(null)}>
          <ArrowLeft aria-hidden className="icon" /> {words.backToStyles}
        </Button>
        <Field
          label={words.styleName}
          value={style.name}
          onChange={(event) => change({ name: event.target.value }, 'style name')}
        />
        <TextFields
          look={style.text}
          precise={precise}
          onChange={(values, slide) => change({ text: { ...style.text, ...values } }, slide)}
        />
      </Section>
      <Section title={words.paragraph}>
        <ParagraphFields
          look={style.paragraph}
          usual={undefined}
          precise={precise}
          onChange={(values, slide) =>
            change({ paragraph: { ...style.paragraph, ...values } }, slide)
          }
        />
        {!fixed.has(style.id) && (
          <Button
            onClick={() => {
              setChosen(null)
              onCommit(
                [{ type: 'deleteStyle', styleId: style.id, replaceWith: 'body' }],
                words.steps.deleteStyle,
              )
            }}
          >
            {words.deleteStyle}
          </Button>
        )}
      </Section>
    </div>
  )
}
