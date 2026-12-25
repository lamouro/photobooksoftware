import type { Book } from '@photobook/core'
import { Field } from '../../ui/Field.tsx'
import { Section } from '../Section.tsx'
import { words } from './words.ts'

const names = {
  title: words.bookTitle,
  subtitle: words.bookSubtitle,
  author: words.bookAuthor,
}
type Key = keyof typeof names
type Props = { book: Book; onChange: (values: Partial<Pick<Book, Key>>, slide: string) => void }

export function BookPanel({ book, onChange }: Props) {
  return (
    <Section title={words.book}>
      {(Object.keys(names) as Key[]).map((key) => (
        <Field
          key={key}
          label={names[key]}
          value={book[key]}
          onChange={(event) => onChange({ [key]: event.target.value }, key)}
        />
      ))}
    </Section>
  )
}
