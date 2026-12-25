const count = (amount: number, one: string, many = `${one}s`) =>
  `${amount} ${amount === 1 ? one : many}`

export const checkText = {
  title: 'Book check',
  checking: 'Checking your book',
  failed: 'The check couldn’t finish. Change something or open the book again to retry.',
  clean: 'No problems found.',
  cleanHelp: 'This book is ready to print.',
  summary: (stops: number, warnings: number, notes: number) =>
    [
      stops && `${stops} to fix before printing`,
      warnings && count(warnings, 'warning'),
      notes && count(notes, 'note'),
    ]
      .filter(Boolean)
      .join(', ') || 'Every warning is accepted.',
  groups: { stop: 'Fix before printing', warning: 'Warnings', note: 'Notes' },
  accepted: (amount: number) => `Accepted (${amount})`,
  show: 'Show',
  keep: 'Keep it',
  help: { findPhotos: 'Find photos', enterSize: 'Enter new size' },
  close: 'Close the check',
  check: 'Check',
  checkWords: (amount: number) => (amount ? `Check (${amount})` : 'Check'),
  count: (amount: number) => (amount ? `${amount} to check` : 'No warnings'),
  counting: 'Checking',
  notChecked: 'Not checked',
}
