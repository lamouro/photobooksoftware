import {
  type BookSpec,
  type CoverType,
  coverParts,
  type Edges,
  exportedPage,
  isBookPrinter,
  isMeasuredFor,
  measureLimits,
  pageStep,
  type PrinterProfile,
  spineEstimate,
  writeMeasure,
} from '@photobook/core'
import { ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { MeasureField } from '../editor/MeasureField.tsx'
import type { EditorSettings } from '../editor/settings.ts'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Field } from '../ui/Field.tsx'
import { Select } from '../ui/Select.tsx'
import { Switch } from '../ui/Switch.tsx'
import './PrinterDialog.css'
import { text } from './text.ts'

type Props = {
  spec: BookSpec
  pages: number
  units: EditorSettings['units']
  onSave: (profile: PrinterProfile) => void
  onClose: () => void
}
type Pair = { width: number | null; height: number | null }

const megabyte = 1_000_000
const nothing: Pair = { width: null, height: null }
const whole = ({ width, height }: Pair) =>
  width !== null && height !== null ? { width, height } : null
const edges: (keyof Edges)[] = ['top', 'bottom', 'outside', 'inside']
const hasBoards = (cover: CoverType) => cover === 'hardcover' || cover === 'layflat'

export function PrinterDialog({ spec, pages, units, onSave, onClose }: Props) {
  const [profile, setProfile] = useState(spec.profile)
  const [page, setPage] = useState<Pair>(profile.exportedPage ?? nothing)
  const [cover, setCover] = useState<Pair>(profile.exportedCover ?? nothing)
  const set = (values: Partial<PrinterProfile>) => setProfile((now) => ({ ...now, ...values }))
  const estimated = exportedPage({ ...spec, profile: { ...profile, exportedPage: null } })
  const guess = (length: number) => text.estimates(writeMeasure(length, units))
  const { enteredFor } = spec.profile
  const isOutOfDate = !isMeasuredFor(spec, pages)
  const [isConfirmed, setConfirmed] = useState(false)

  const optional = (
    key: 'spineWidth' | 'flapWidth' | 'hingeWidth' | 'coverWrap',
    empty: string = text.notEntered,
  ) => (
    <MeasureField
      key={key}
      label={text.fields[key]}
      unit={units}
      least={0}
      most={measureLimits.part}
      value={profile[key]}
      empty={empty}
      onChange={(length) => set({ [key]: length })}
      onClear={() => set({ [key]: null })}
    />
  )
  const required = (key: 'safeMargin' | 'hardcoverSafeMargin') => (
    <MeasureField
      label={text.fields[key]}
      unit={units}
      least={0}
      value={profile[key]}
      onChange={(length) => set({ [key]: length })}
    />
  )
  const side = (
    pair: Pair,
    setPair: (pair: Pair) => void,
    most: number,
    key: keyof Pair,
    label: string,
    empty: string,
  ) => (
    <MeasureField
      label={label}
      unit={units}
      least={1}
      most={most}
      value={pair[key]}
      empty={empty}
      onChange={(length) => setPair({ ...pair, [key]: length })}
      onClear={() => setPair({ ...pair, [key]: null })}
    />
  )
  const limit = (key: 'pageFileLimit' | 'coverFileLimit', label: string) => (
    <Field
      type="number"
      min={1}
      label={label}
      value={profile[key] / megabyte}
      onChange={({ target: { valueAsNumber } }) => {
        if (valueAsNumber > 0) set({ [key]: valueAsNumber * megabyte })
      }}
    />
  )

  function save() {
    const exportedCover = whole(cover)
    const isMeasured = exportedCover !== null || profile.spineWidth !== null
    const isChanged =
      exportedCover?.width !== spec.profile.exportedCover?.width ||
      exportedCover?.height !== spec.profile.exportedCover?.height ||
      profile.spineWidth !== spec.profile.spineWidth
    const isCurrent = !isOutOfDate || isChanged || isConfirmed
    onSave({
      ...profile,
      name: profile.name.trim() || spec.profile.name,
      exportedPage: whole(page),
      exportedCover,
      enteredFor: !isMeasured ? null : isCurrent ? { pages, paper: spec.paper } : enteredFor,
      ...(isCurrent && { measuredFor: { size: spec.size, cover: spec.cover } }),
    })
  }

  return (
    <Dialog
      wide
      title={text.measurements}
      message={text.copyNumbers}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{text.cancel}</Button>
          <Button kind="primary" onClick={save}>
            {text.save}
          </Button>
        </>
      }
    >
      <div className="printer-top">
        <Field
          label={text.profileName}
          value={profile.name}
          maxLength={200}
          onChange={({ target: { value } }) => set({ name: value })}
        />
        <Button onClick={() => void window.editing.openCalculator()}>
          <ExternalLink aria-hidden className="icon" /> {text.openCalculator}
        </Button>
      </div>
      <p className="hint">
        {enteredFor
          ? isOutOfDate
            ? text.outOfDate
            : text.enteredFor(enteredFor.pages, text.papers[enteredFor.paper])
          : text.estimateWarning}
      </p>
      {isOutOfDate && (
        <Switch
          label={text.confirm(pages, text.papers[spec.paper])}
          checked={isConfirmed}
          onChange={setConfirmed}
        />
      )}
      <div className="printer-fields">
        {side(
          page,
          setPage,
          measureLimits.page,
          'width',
          text.fields.pageWidth,
          guess(estimated.width),
        )}
        {side(
          page,
          setPage,
          measureLimits.page,
          'height',
          text.fields.pageHeight,
          guess(estimated.height),
        )}
        {side(
          cover,
          setCover,
          measureLimits.cover,
          'width',
          text.fields.coverWidth,
          text.notEntered,
        )}
        {side(
          cover,
          setCover,
          measureLimits.cover,
          'height',
          text.fields.coverHeight,
          text.notEntered,
        )}
        {optional('spineWidth', guess(spineEstimate(spec, pages)))}
        {coverParts[spec.cover].map((key) => optional(key))}
        {edges.map((edge) => (
          <MeasureField
            key={edge}
            label={text.fields[edge]}
            unit={units}
            least={0}
            most={measureLimits.part}
            value={profile.bleed[edge]}
            onChange={(length) => set({ bleed: { ...profile.bleed, [edge]: length } })}
          />
        ))}
        {required('safeMargin')}
        {hasBoards(spec.cover) && required('hardcoverSafeMargin')}
        <Select
          label={text.color}
          value={profile.color}
          options={Object.entries(text.colors) as ['cmyk' | 'rgb', string][]}
          onChange={(color) => set({ color })}
        />
        {spec.size === 'magazine' && (
          <Select
            label={text.magazineStep}
            value={String(pageStep({ ...spec, profile }))}
            options={['2', '4', '8', '16'].map((step) => [step, step])}
            onChange={(step) => set({ magazineStep: Number(step) })}
          />
        )}
        {limit('pageFileLimit', text.pageLimit)}
        {limit('coverFileLimit', text.coverLimit)}
      </div>
      <p className="hint">{text.bleedHelp}</p>
      {!isBookPrinter(profile) && (
        <Switch
          label={text.cropMarks}
          checked={profile.cropMarks}
          onChange={(cropMarks) => set({ cropMarks })}
        />
      )}
    </Dialog>
  )
}
