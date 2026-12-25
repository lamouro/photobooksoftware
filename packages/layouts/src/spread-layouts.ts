import { caption, field, fullBleed, grid, makeLayouts, on, photo, text } from './slots.ts'

const both = { on: 'both' } as const
const left = { on: 'left' } as const
const right = { on: 'right' } as const

export const spreadLayouts = makeLayouts('spread', {
  'spread-full': ['Full spread', fullBleed([0, 0, 1, 1], both)],
  'spread-two-thirds': [
    'Two-thirds and column',
    fullBleed([0, 0, 0.7, 1], both),
    text('heading', [0.52, 0.5, 0.48, 0.12], { ...right, verticalAlign: 'bottom' }),
    text('body', [0.52, 0.63, 0.48, 0.37], right),
  ],
  'spread-panorama': [
    'Panorama band',
    fullBleed([0, 0.22, 1, 0.5], both),
    caption(0, [0, 0.8, 0.6, 0.14], null, left),
  ],
  'spread-inset-row': [
    'Panorama with inset row',
    fullBleed([0, 0, 1, 0.64], both),
    ...on('left', grid(2, 1, [0, 0.64, 1, 0.36])),
    ...on('right', grid(2, 1, [0, 0.64, 1, 0.36])),
  ],
  'spread-hero-grid': [
    'Full page beside four',
    fullBleed([0, 0, 1, 1], left),
    ...on('right', grid(2, 2)),
  ],
  'spread-hero-letter': [
    'Full page beside words',
    fullBleed([0, 0, 1, 1], left),
    field('chapterName', 'chapter', [0.08, 0.16, 0.84, 0.24], {
      ...right,
      verticalAlign: 'bottom',
    }),
    text('body', [0.08, 0.44, 0.76, 0.46], right),
  ],
  'spread-two-thirds-pair': [
    'Two-thirds and a pair',
    fullBleed([0, 0, 0.7, 1], both),
    ...on('right', grid(1, 2, [0.5, 0.12, 0.5, 0.76])),
  ],
  'spread-gallery': [
    'Gallery line',
    ...on('left', grid(3, 1, [0, 0.32, 1, 0.32])),
    ...on('right', grid(3, 1, [0, 0.32, 1, 0.32])),
  ],
  'spread-facing': [
    'Facing pair',
    photo([0.08, 0.12, 0.84, 0.7], left),
    photo([0.08, 0.12, 0.84, 0.7], right),
    caption(0, [0.08, 0.85, 0.84, 0.1], null, left),
    caption(1, [0.08, 0.85, 0.84, 0.1], null, right),
  ],
  'spread-stepping': [
    'Panorama and two',
    photo([0, 0, 1, 0.6], both),
    ...on('right', grid(2, 1, [0, 0.6, 1, 0.4])),
    caption(0, [0, 0.64, 0.46, 0.3], null, left),
  ],
  'spread-wide-margin': ['Quiet panorama', photo([0.06, 0.16, 0.88, 0.6], both)],
  'spread-large-seven': [
    'Large page, six beside',
    photo([0, 0, 1, 1], left),
    ...on('right', grid(2, 3)),
  ],
})
