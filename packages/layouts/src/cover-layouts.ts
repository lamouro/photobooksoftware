import type { TextSlot } from './layout.ts'
import { field, fullBleed, makeLayouts, on, oval, photo } from './slots.ts'
import type { Share } from './layout.ts'

const front = { on: 'front' } as const
const title = (box: Share, values: Partial<TextSlot> = {}) =>
  field('bookTitle', 'title', box, { ...front, ...values })
const subtitle = (box: Share, values: Partial<TextSlot> = {}) =>
  field('bookSubtitle', 'subtitle', box, { ...front, ...values })
const author = (box: Share, values: Partial<TextSlot> = {}) =>
  field('author', 'subtitle', box, { ...front, ...values })
const low = { verticalAlign: 'bottom' } as const
const centered = { ...low, align: 'center' } as const
const plate = { align: 'center', panel: true, overlaps: true, verticalAlign: 'middle' } as const

export const coverLayouts = makeLayouts('cover', {
  'cover-above-title': [
    'Photo above title',
    fullBleed([0, 0, 1, 0.68], front),
    title([0, 0.7, 1, 0.16], low),
    subtitle([0, 0.87, 1, 0.13]),
  ],
  'cover-framed': [
    'Framed',
    photo([0.12, 0, 0.76, 0.56], front),
    title([0, 0.58, 1, 0.2], centered),
    subtitle([0, 0.79, 1, 0.1], { align: 'center' }),
    author([0, 0.9, 1, 0.1], centered),
  ],
  'cover-title-first': [
    'Title first',
    title([0, 0, 1, 0.18], low),
    subtitle([0, 0.19, 1, 0.1]),
    fullBleed([0, 0.36, 1, 0.64], front),
  ],
  'cover-label': ['Label', fullBleed([0, 0, 1, 1], front), title([0.1, 0.62, 0.8, 0.22], plate)],
  'cover-wraparound': [
    'Wraparound',
    fullBleed([0, 0, 1, 1], { on: 'cover' }),
    title([0, 0.76, 1, 0.24], plate),
  ],
  'cover-oval': [
    'Oval above title',
    ...on('front', [oval([0.18, 0, 0.64, 0.62])]),
    title([0, 0.66, 1, 0.16], centered),
    subtitle([0, 0.83, 1, 0.1], { align: 'center' }),
  ],
  'cover-side': [
    'Photo beside title',
    fullBleed([0, 0, 0.5, 1], front),
    title([0.52, 0.28, 0.48, 0.3], { ...low, align: 'left' }),
    subtitle([0.52, 0.6, 0.48, 0.2], { align: 'left' }),
    author([0.52, 0.88, 0.48, 0.12], { ...low, align: 'left' }),
  ],
  'cover-small-photo': [
    'Small photo, large title',
    photo([0, 0, 0.42, 0.34], front),
    title([0, 0.56, 1, 0.28], { ...low, align: 'left' }),
    subtitle([0, 0.86, 1, 0.14], { align: 'left' }),
  ],
  'cover-words': [
    'Words in front, photo behind',
    title([0, 0.2, 1, 0.32], low),
    subtitle([0.05, 0.54, 0.9, 0.12]),
    author([0.05, 0.88, 0.9, 0.12], low),
    fullBleed([0, 0, 1, 1], { on: 'back' }),
  ],
  'cover-letterbox': [
    'Letterbox',
    title([0, 0, 1, 0.26], low),
    fullBleed([0, 0.32, 1, 0.42], front),
    subtitle([0, 0.77, 1, 0.1]),
    author([0, 0.88, 1, 0.12], low),
  ],
  'cover-corner': [
    'Corner',
    title([0, 0, 1, 0.18], { ...low, align: 'left' }),
    subtitle([0, 0.19, 1, 0.09], { align: 'left' }),
    fullBleed([0.26, 0.38, 0.74, 0.62], front),
  ],
  'cover-full': [
    'Full photo, title on a strip',
    fullBleed([0, 0, 1, 1], front),
    title([0, 0, 1, 0.2], plate),
  ],
})
