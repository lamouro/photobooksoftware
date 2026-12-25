import type { Book, Color, FieldName, TextBox } from '@photobook/core'
import {
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  CircleAlert,
  Info,
  type LucideIcon,
  TextCursorInput,
} from 'lucide-react'
import { useState } from 'react'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Menu } from '../../ui/Menu.tsx'
import { Select } from '../../ui/Select.tsx'
import { Switch } from '../../ui/Switch.tsx'
import { ColorField } from '../ColorField.tsx'
import { MeasureField } from '../MeasureField.tsx'
import { Section } from '../Section.tsx'
import type { EditorSettings } from '../settings.ts'
import { focusNow } from './elements.ts'
import type { Formatting } from './formatting.ts'
import { ParagraphFields, TextFields, Toggle } from './LookFields.tsx'
import { noticesFor } from './problems.ts'
import type { Typing } from './useTyping.ts'
import { words } from './words.ts'
import './text.css'

type BoxValues = Partial<
  Pick<TextBox, 'verticalAlign' | 'inset' | 'background' | 'columns' | 'columnGap'>
>
type Props = {
  book: Book
  boxes: TextBox[]
  typing: Typing
  formatting: Formatting
  fields: Partial<Record<FieldName, string>>
  units: EditorSettings['units']
  precise: boolean
  onBox: (values: BoxValues, slide?: string) => void
  onField: (field: FieldName) => void
  onEdit: () => void
}

const white: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 0 }
const verticals: [TextBox['verticalAlign'], LucideIcon][] = [
  ['top', AlignVerticalJustifyStart],
  ['middle', AlignVerticalJustifyCenter],
  ['bottom', AlignVerticalJustifyEnd],
]
const fieldNames = (Object.entries(words.fields) as [FieldName, string][]).filter(
  ([field]) => field !== 'contents',
)

export function TextPanel(props: Props) {
  const { book, boxes, typing, formatting, fields, units, precise, onBox } = props
  const [newName, setNewName] = useState<string | null>(null)
  const { shared, styleId, isChanged } = formatting
  const [box] = boxes
  if (!box) return null
  const styles = Object.values(book.styles).map(({ id, name }): [string, string] => [id, name])
  const hasMargins = boxes.some(({ inset }) => inset)
  const hasColumns = boxes.some(({ columns }) => columns > 1)
  return (
    <>
      <Section title={words.text}>
        {!typing.isOn && boxes.length === 1 && (
          <Button disabled={typing.isAutomatic} onClick={props.onEdit}>
            {words.typeHere}
          </Button>
        )}
        {noticesFor(typing.layout).map(({ isBad, message }) => (
          <p key={message} className="text-notice">
            {isBad ? (
              <CircleAlert aria-hidden className="icon" />
            ) : (
              <Info aria-hidden className="icon icon-note" />
            )}
            {message}
          </p>
        ))}
        <Select
          label={words.style}
          value={styleId ?? ''}
          options={styleId ? styles : [['', words.mixed], ...styles]}
          onChange={(id) => id && formatting.chooseStyle(id)}
        />
        {isChanged && (
          <div className="text-changed">
            <p>{words.changed}</p>
            <Button onClick={formatting.clear}>{words.clear}</Button>
            {styleId && <Button onClick={formatting.pushIntoStyle}>{words.push}</Button>}
          </div>
        )}
        {precise && newName === null && (
          <Button kind="quiet" onClick={() => setNewName('')}>
            {words.newStyle}
          </Button>
        )}
        {precise && newName !== null && (
          <form
            className="text-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!newName.trim()) return
              formatting.addStyle(newName.trim())
              setNewName(null)
            }}
          >
            <Field
              label={words.styleName}
              value={newName}
              ref={focusNow}
              onChange={(event) => setNewName(event.target.value)}
            />
            <Button type="submit" disabled={!newName.trim()}>
              {words.addStyle}
            </Button>
          </form>
        )}
        <TextFields look={shared.text} precise={precise} onChange={formatting.setText} />
      </Section>
      <Section title={words.paragraph}>
        <ParagraphFields
          look={shared.paragraph}
          usual={styleId ? book.styles[styleId]?.paragraph : undefined}
          precise={precise}
          onChange={formatting.setParagraph}
        />
        {boxes.length === 1 && (
          <div className="buttons">
            <Menu
              icon={TextCursorInput}
              label={words.field}
              items={fieldNames.map(([field, name]) => ({
                name: words.fieldNow(name, fields[field] ?? ''),
                disabled: !fields[field],
                onChoose: () => props.onField(field),
              }))}
            />
            <span aria-hidden>{words.field}</span>
          </div>
        )}
      </Section>
      <Section title={words.box}>
        <div className="buttons">
          {verticals.map(([verticalAlign, icon]) => (
            <Toggle
              key={verticalAlign}
              icon={icon}
              label={words.verticalAligns[verticalAlign]}
              isOn={boxes.every((each) => each.verticalAlign === verticalAlign)}
              onChange={() => onBox({ verticalAlign })}
            />
          ))}
        </div>
        <Switch
          label={words.hasBackground}
          checked={box.background !== null}
          onChange={(isOn) => onBox({ background: isOn ? white : null })}
        />
        {box.background && (
          <ColorField
            label={words.background}
            color={box.background}
            onChange={(background) => onBox({ background }, 'text background')}
          />
        )}
        <div className="pairs">
          {(precise || hasMargins) && (
            <MeasureField
              label={words.inset}
              unit={units}
              least={0}
              value={box.inset}
              onChange={(inset) => onBox({ inset })}
            />
          )}
          {(precise || hasColumns) && (
            <>
              <Field
                type="number"
                min={1}
                max={4}
                label={words.columns}
                value={box.columns}
                onChange={({ target: { valueAsNumber } }) => {
                  if (valueAsNumber >= 1 && valueAsNumber <= 4) {
                    onBox({ columns: Math.round(valueAsNumber) })
                  }
                }}
              />
              {hasColumns && (
                <MeasureField
                  label={words.columnGap}
                  unit={units}
                  least={0}
                  value={box.columnGap}
                  onChange={(columnGap) => onBox({ columnGap })}
                />
              )}
            </>
          )}
        </div>
      </Section>
    </>
  )
}
