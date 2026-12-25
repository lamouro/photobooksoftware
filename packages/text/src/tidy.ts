export type Tidying = { quotes: boolean; dashes: boolean; ellipses: boolean }

const opens = /(^|[\s([{<\u2013\u2014\u2018\u201c-])$/

export function tidyTyped(
  before: string,
  typed: string,
  { quotes, dashes, ellipses }: Tidying,
): { back: number; text: string } | null {
  if (quotes && typed === '"') return { back: 0, text: opens.test(before) ? '“' : '”' }
  if (quotes && typed === "'") return { back: 0, text: opens.test(before) ? '‘' : '’' }
  if (dashes && typed === '-' && /(^|[^-])-$/.test(before)) {
    return { back: 1, text: before.endsWith(' -') ? '–' : '—' }
  }
  if (ellipses && typed === '.' && /(^|[^.])\.\.$/.test(before)) return { back: 2, text: '…' }
  return null
}
