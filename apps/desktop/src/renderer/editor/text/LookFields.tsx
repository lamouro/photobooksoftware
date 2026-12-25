import type { ParagraphLook, TextLook } from '@photobook/core'
import {
  Bold,
  CaseUpper,
  Italic,
  List,
  ListOrdered,
  type LucideIcon,
  Subscript,
  Superscript,
  TextAlignCenter,
  TextAlignEnd,
  TextAlignJustify,
  TextAlignStart,
  Underline,
} from 'lucide-react'
import { fonts } from '../../fonts.ts'
import { IconButton } from '../../ui/IconButton.tsx'
import { Field } from '../../ui/Field.tsx'
import { Select } from '../../ui/Select.tsx'
import { ColorField } from '../ColorField.tsx'
import { MeasureField } from '../MeasureField.tsx'
import { boldWeight, isBold } from './formatting.ts'
import { words } from './words.ts'

const black: TextLook['color'] = { space: 'cmyk', c: 0, m: 0, y: 0, k: 100 }
const [smallest, largest] = [5, 300]

export const keepFocus = {
  onMouseDown: (event: { preventDefault: () => void }) => event.preventDefault(),
}

export function Toggle({
  icon,
  label,
  isOn,
  disabled = false,
  onChange,
}: {
  icon: LucideIcon
  label: string
  isOn: boolean
  disabled?: boolean
  onChange: (isOn: boolean) => void
}) {
  return (
    <IconButton
      icon={icon}
      label={label}
      aria-pressed={isOn}
      disabled={disabled}
      onClick={() => onChange(!isOn)}
      {...keepFocus}
    />
  )
}

function familyOptions(family: string | undefined): [string, string][] {
  const known = new Map(fonts.faces.map((face) => [face.family, face]))
  const names = [...known.values()].map(({ family: name, noEmbedding }): [string, string] => [
    name,
    noEmbedding ? words.wontExport(name) : name,
  ])
  if (family === undefined) return [['', words.mixed], ...names]
  return known.has(family) ? names : [[family, words.notHere(family)], ...names]
}

type TextProps = {
  look: Partial<TextLook>
  precise: boolean
  onChange: (values: Partial<TextLook>, slide?: string) => void
}

export function TextFields({ look, precise, onChange }: TextProps) {
  const { family, weight, size } = look
  const faces = fonts.faces.filter((face) => face.family === family)
  const weights = [...new Set(faces.map((face) => face.weight))].toSorted((a, b) => a - b)
  const hasBold = !family || weights.some(isBold)
  const hasItalic = !family || faces.some(({ italic }) => italic)
  const isPlainWeight = weight === undefined || weight === 400 || weight === boldWeight
  const own: [number, string][] = weights.map((each) => [each, words.weights[each] ?? `${each}`])
  const weightOptions: [string, string][] = [
    ...(weight === undefined || !weights.includes(weight)
      ? [
          [`${weight ?? ''}`, weight ? (words.weights[weight] ?? `${weight}`) : words.mixed] as [
            string,
            string,
          ],
        ]
      : []),
    ...own.map(([each, name]): [string, string] => [`${each}`, name]),
  ]
  return (
    <>
      <Select
        label={words.family}
        value={family ?? ''}
        options={familyOptions(family)}
        onChange={(chosen) => chosen && onChange({ family: chosen })}
      />
      {faces.some(({ noEmbedding }) => noEmbedding) && (
        <p className="hint">{words.wontExportHelp}</p>
      )}
      <div className="pairs">
        <MeasureField
          label={words.size}
          unit="pt"
          least={0}
          value={size ?? null}
          empty={words.mixed}
          onChange={(points) =>
            onChange({ size: Math.min(largest, Math.max(smallest, points)) }, 'size')
          }
        />
        <ColorField
          label={words.color}
          color={look.color ?? black}
          onChange={(color) => onChange({ color }, 'color')}
        />
      </div>
      {(precise || !isPlainWeight) && family && (
        <Select
          label={words.weight}
          value={`${weight ?? ''}`}
          options={weightOptions}
          onChange={(chosen) => chosen && onChange({ weight: Number(chosen) })}
        />
      )}
      <div className="buttons">
        <Toggle
          icon={Bold}
          label={words.bold}
          isOn={isBold(weight)}
          disabled={!hasBold}
          onChange={(isOn) => onChange({ weight: isOn ? boldWeight : 400 })}
        />
        <Toggle
          icon={Italic}
          label={words.italic}
          isOn={look.italic === true}
          disabled={!hasItalic}
          onChange={(italic) => onChange({ italic })}
        />
        <Toggle
          icon={Underline}
          label={words.underline}
          isOn={look.underline === true}
          onChange={(underline) => onChange({ underline })}
        />
        {(precise || look.capitals !== false) && (
          <Toggle
            icon={CaseUpper}
            label={words.capitals}
            isOn={look.capitals === true}
            onChange={(capitals) => onChange({ capitals })}
          />
        )}
        {(precise || look.baseline !== 'normal') && (
          <>
            <Toggle
              icon={Superscript}
              label={words.raised}
              isOn={look.baseline === 'raised'}
              onChange={(isOn) => onChange({ baseline: isOn ? 'raised' : 'normal' })}
            />
            <Toggle
              icon={Subscript}
              label={words.lowered}
              isOn={look.baseline === 'lowered'}
              onChange={(isOn) => onChange({ baseline: isOn ? 'lowered' : 'normal' })}
            />
          </>
        )}
      </div>
      {(precise || look.letterSpacing !== 0) && (
        <MeasureField
          label={words.letterSpacing}
          unit="pt"
          value={look.letterSpacing === undefined ? null : spacingIn(look)}
          empty={words.mixed}
          onChange={(points) =>
            onChange({ letterSpacing: (points / (size ?? 10)) * 1000 }, 'letter spacing')
          }
        />
      )}
    </>
  )
}

const spacingIn = ({ letterSpacing = 0, size = 10 }: Partial<TextLook>) =>
  (letterSpacing / 1000) * size

const aligns: [ParagraphLook['align'], LucideIcon][] = [
  ['left', TextAlignStart],
  ['center', TextAlignCenter],
  ['right', TextAlignEnd],
  ['justify', TextAlignJustify],
]
const lists: ['bullet' | 'number', LucideIcon][] = [
  ['bullet', List],
  ['number', ListOrdered],
]

type ParagraphProps = {
  look: Partial<ParagraphLook>
  usual: ParagraphLook | undefined
  precise: boolean
  onChange: (values: Partial<ParagraphLook>, slide?: string) => void
}

export function ParagraphFields({ look, usual, precise, onChange }: ParagraphProps) {
  const measure = (key: 'spaceBefore' | 'spaceAfter' | 'firstLineIndent') =>
    (precise || !usual || look[key] !== usual[key]) && (
      <MeasureField
        key={key}
        label={words[key]}
        unit="pt"
        least={key === 'firstLineIndent' ? -Infinity : 0}
        value={look[key] ?? null}
        empty={words.mixed}
        onChange={(points) => onChange({ [key]: points }, key)}
      />
    )
  return (
    <>
      <div className="buttons">
        {aligns.map(([align, icon]) => (
          <Toggle
            key={align}
            icon={icon}
            label={words.aligns[align]}
            isOn={look.align === align}
            onChange={() => onChange({ align })}
          />
        ))}
        {lists.map(([list, icon]) => (
          <Toggle
            key={list}
            icon={icon}
            label={words.lists[list]}
            isOn={look.list === list}
            onChange={(isOn) => onChange({ list: isOn ? list : 'none' })}
          />
        ))}
      </div>
      <div className="pairs">
        {(precise || !usual || look.lineSpacing !== usual.lineSpacing) && (
          <Field
            type="number"
            min={0.5}
            max={5}
            step={0.05}
            label={words.lineSpacing}
            placeholder={words.mixed}
            value={look.lineSpacing ?? ''}
            onChange={({ target: { valueAsNumber } }) => {
              if (valueAsNumber >= 0.5 && valueAsNumber <= 5) {
                onChange({ lineSpacing: valueAsNumber }, 'lines')
              }
            }}
          />
        )}
        {measure('spaceBefore')}
        {measure('spaceAfter')}
        {measure('firstLineIndent')}
      </div>
    </>
  )
}
