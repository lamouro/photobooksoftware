import { type Command, startingStyles, type TextStyle } from '@photobook/core'
import { X } from 'lucide-react'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { IconButton } from '../../ui/IconButton.tsx'
import { Section } from '../Section.tsx'
import { focusNow } from './elements.ts'
import { ParagraphFields, TextFields } from './LookFields.tsx'
import type { Commit } from './useTyping.ts'
import { words } from './words.ts'
import './text.css'

type Props = { edited: TextStyle; precise: boolean; onCommit: Commit; onClose: () => void }

const fixed = new Set(startingStyles().map(({ id }) => id))

export function StylePanel({ edited: style, precise, onCommit, onClose }: Props) {
  const change = (values: Partial<TextStyle>, slide?: string) => {
    const command: Command = { type: 'putStyles', styles: [{ ...style, ...values }] }
    const merge = slide && { key: `${slide} ${style.id}`, pause: 1000 }
    onCommit([command], words.steps.style, merge ? { merge } : {})
  }
  return (
    <aside className="settings-panel" aria-label={words.editStyle(style.name)}>
      <header className="panel-head">
        <h2>{style.name}</h2>
        <IconButton icon={X} label={words.closeStyle} ref={focusNow} onClick={onClose} />
      </header>
      <Section title={words.style}>
        <p className="hint">{words.stylesHelp}</p>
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
              onClose()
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
    </aside>
  )
}
