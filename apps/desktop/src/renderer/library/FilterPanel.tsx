import { text } from '../text.ts'
import { Button } from '../ui/Button.tsx'
import { Field } from '../ui/Field.tsx'
import { Select } from '../ui/Select.tsx'
import { Switch } from '../ui/Switch.tsx'
import { everything, type Filters } from './select.ts'

type Props = {
  filters: Filters
  analyzed: boolean
  onChange: (changes: Partial<Filters>) => void
}

const entries = <T extends string>(names: Record<T, string>) =>
  Object.entries(names) as [T, string][]

export function FilterPanel({ filters, analyzed, onChange }: Props) {
  const { search: _search, albumId: _albumId, ...cleared } = everything
  return (
    <section className="library-filters" aria-label={text.filter}>
      <Select
        label={text.used}
        value={filters.use}
        options={entries(text.uses)}
        onChange={(use) => onChange({ use })}
      />
      <Select
        label={text.rating}
        value={String(filters.rating) as keyof typeof text.ratings}
        options={entries(text.ratings)}
        onChange={(rating) => onChange({ rating: Number(rating) })}
      />
      <Select
        label={text.shape}
        value={filters.shape}
        options={entries(text.shapes)}
        onChange={(shape) => onChange({ shape })}
      />
      <Select
        label={text.source}
        value={filters.source}
        options={entries(text.sources)}
        onChange={(source) => onChange({ source })}
      />
      <Field
        label={text.from}
        type="date"
        value={filters.from}
        onChange={(event) => onChange({ from: event.target.value })}
      />
      <Field
        label={text.to}
        type="date"
        value={filters.to}
        onChange={(event) => onChange({ to: event.target.value })}
      />
      <Switch
        label={text.onlyFavorites}
        checked={filters.favorites}
        onChange={(favorites) => onChange({ favorites })}
      />
      <Switch
        label={text.onlySmall}
        checked={filters.small}
        onChange={(small) => onChange({ small })}
      />
      {filters.suggested && (
        <Switch label={text.onlySuggested} checked onChange={() => onChange({ suggested: null })} />
      )}
      {analyzed && (
        <>
          <Switch
            label={text.onlyBlurry}
            checked={filters.blurry}
            onChange={(blurry) => onChange({ blurry })}
          />
          <Switch
            label={text.onlyLookalikes}
            checked={filters.lookalikes}
            onChange={(lookalikes) => onChange({ lookalikes })}
          />
        </>
      )}
      <Switch
        label={text.showHidden}
        checked={filters.hidden}
        onChange={(hidden) => onChange({ hidden })}
      />
      <Button onClick={() => onChange(cleared)}>{text.clearFilters}</Button>
    </section>
  )
}
