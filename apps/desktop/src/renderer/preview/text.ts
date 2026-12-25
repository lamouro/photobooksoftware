import type { View } from './pages.ts'

export const previewText = {
  title: 'Preview',
  close: 'Close the preview',
  previous: 'Previous pages',
  next: 'Next pages',
  slider: 'Pages',
  wholeCover: 'Show the whole cover',
  printColors: 'Print colors',
  colorNote: 'A guess at the printed colors. Screens differ.',
  colorsFailed: 'The print colors couldn’t be read, so the screen colors are shown.',
  drawing: 'Drawing the pages',
  failed:
    'These pages couldn’t be drawn. Try the next pages, or close the preview and open it again.',
  place: ({ kind, numbers, parts }: View, last: number) => {
    if (kind === 'front') return 'Front cover'
    if (kind === 'back') return 'Back cover'
    if (kind === 'cover') return 'Whole cover: back, spine and front'
    const inside = parts.some(({ page }) => page.kind === 'inside') ? 'Inside cover, ' : ''
    return `${inside}${numbers.length > 1 ? 'Pages' : 'Page'} ${numbers.join(' and ')} of ${last}`
  },
}
