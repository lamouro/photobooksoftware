import { findLayout } from './layout.ts'
import { caption, field, fullBleed, grid, makeLayouts, oval, photo, text } from './slots.ts'

const words = makeLayouts('page', {
  'chapter-opener': [
    'Chapter opener',
    field('chapterName', 'chapter', [0, 0.24, 0.8, 0.22], { verticalAlign: 'bottom' }),
    text('body', [0, 0.5, 0.6, 0.34]),
  ],
  quote: ['Quote', text('quote', [0.14, 0.26, 0.72, 0.42], { verticalAlign: 'middle' })],
  contents: [
    'Contents',
    text('heading', [0, 0, 1, 0.1]),
    field('contents', 'body', [0, 0.18, 1, 0.82], { columns: 2 }),
  ],
  letter: ['Letter', text('body', [0.13, 0.1, 0.74, 0.8])],
  colophon: ['Colophon', text('caption', [0, 0.72, 0.5, 0.28], { verticalAlign: 'bottom' })],
  blank: ['Blank'],
})

const one = makeLayouts('page', {
  'one-full': ['Full bleed', fullBleed([0, 0, 1, 1])],
  'one-page': ['Within the margins', photo([0, 0, 1, 1])],
  'one-wide-margin': ['Wide margin', photo([0.12, 0.14, 0.76, 0.66])],
  'one-offset': [
    'Offset with caption',
    photo([0.24, 0, 0.76, 0.76]),
    caption(0, [0.24, 0.78, 0.76, 0.14]),
  ],
  'one-oval': [
    'Oval',
    oval([0.12, 0.06, 0.76, 0.74]),
    caption(0, [0.12, 0.85, 0.76, 0.1], 'center'),
  ],
  'one-two-thirds': [
    'Top two-thirds',
    fullBleed([0, 0, 1, 0.66]),
    caption(0, [0, 0.72, 0.62, 0.24]),
  ],
  'one-story': [
    'Story above photo',
    text('heading', [0, 0, 1, 0.1]),
    text('body', [0, 0.12, 0.8, 0.27]),
    photo([0, 0.42, 1, 0.58]),
  ],
  'one-postcard': [
    'Postcard',
    photo([0.23, 0.26, 0.54, 0.38]),
    caption(0, [0.23, 0.67, 0.54, 0.12], 'center'),
  ],
  'one-half': [
    'Half page beside words',
    fullBleed([0, 0, 0.55, 1]),
    text('body', [0.62, 0.52, 0.38, 0.48], { verticalAlign: 'bottom' }),
  ],
  'one-horizon': ['Horizon', photo([0, 0.27, 1, 0.42]), caption(0, [0, 0.72, 0.7, 0.12])],
})

const two = makeLayouts('page', {
  'two-columns': ['Two columns', ...grid(2, 1)],
  'two-stacked': ['Stacked', ...grid(1, 2)],
  'two-big-small': [
    'Big and small',
    photo([0, 0, 1, 0.64]),
    photo([0.52, 0.64, 0.48, 0.36]),
    caption(1, [0, 0.64, 0.5, 0.36], 'right', { verticalAlign: 'bottom' }),
  ],
  'two-side-by-side': ['Side by side', ...grid(2, 1, [0, 0.2, 1, 0.52])],
  'two-overlap': [
    'Overlapping corner',
    photo([0, 0.04, 0.76, 0.6]),
    photo([0.48, 0.52, 0.52, 0.42], { overlaps: true }),
  ],
  'two-bleed-stacked': [
    'Edge to edge, stacked',
    fullBleed([0, 0, 1, 0.5]),
    fullBleed([0, 0.5, 1, 0.5]),
  ],
  'two-bleed-columns': [
    'Edge to edge, columns',
    fullBleed([0, 0, 0.5, 1]),
    fullBleed([0.5, 0, 0.5, 1]),
  ],
  'two-diagonal': ['Diagonal', photo([0, 0, 0.62, 0.48]), photo([0.38, 0.52, 0.62, 0.48])],
  'two-tall-small': [
    'Tall and small',
    photo([0, 0, 0.6, 1]),
    photo([0.6, 0, 0.4, 0.42]),
    caption(1, [0.62, 0.44, 0.38, 0.2]),
  ],
  'two-story': [
    'Pair above words',
    ...grid(2, 1, [0, 0, 1, 0.52]),
    text('body', [0, 0.57, 1, 0.43], { columns: 2 }),
  ],
})

const three = makeLayouts('page', {
  'three-large-top': [
    'One large, two below',
    photo([0, 0, 1, 0.62]),
    ...grid(2, 1, [0, 0.62, 1, 0.38]),
  ],
  'three-large-left': [
    'One tall, two beside',
    photo([0, 0, 0.6, 1]),
    ...grid(1, 2, [0.6, 0, 0.4, 1]),
  ],
  'three-strips': ['Three strips', ...grid(1, 3)],
  'three-columns': ['Three columns', ...grid(3, 1, [0, 0.12, 1, 0.76])],
  'three-stair': [
    'Stair step',
    photo([0, 0, 0.42, 0.36]),
    photo([0.29, 0.32, 0.42, 0.36], { overlaps: true }),
    photo([0.58, 0.64, 0.42, 0.36], { overlaps: true }),
  ],
  'three-bleed-top': [
    'Edge to edge above two',
    fullBleed([0, 0, 1, 0.58]),
    ...grid(2, 1, [0, 0.58, 1, 0.42]),
  ],
  'three-two-above': ['Two above one', ...grid(2, 1, [0, 0, 1, 0.42]), photo([0, 0.42, 1, 0.58])],
  'three-row': [
    'Row with words',
    ...grid(3, 1, [0, 0.3, 1, 0.32]),
    text('body', [0, 0.67, 0.66, 0.33]),
  ],
  'three-offset': [
    'Tall between two',
    photo([0, 0.1, 0.3, 0.38]),
    photo([0.3, 0, 0.4, 1]),
    photo([0.7, 0.52, 0.3, 0.38]),
  ],
  'three-bleed-side': [
    'Edge to edge beside two',
    fullBleed([0, 0, 0.58, 1]),
    ...grid(1, 2, [0.58, 0.14, 0.42, 0.72]),
  ],
})

const four = makeLayouts('page', {
  'four-grid': ['Grid', ...grid(2, 2)],
  'four-large-top': [
    'One large, three below',
    photo([0, 0, 1, 0.68]),
    ...grid(3, 1, [0, 0.68, 1, 0.32]),
  ],
  'four-large-left': [
    'One tall, three beside',
    photo([0, 0, 0.66, 1]),
    ...grid(1, 3, [0.66, 0, 0.34, 1]),
  ],
  'four-uneven': [
    'Uneven tiles',
    photo([0, 0, 0.58, 0.42]),
    photo([0.58, 0, 0.42, 0.58]),
    photo([0, 0.42, 0.58, 0.58]),
    photo([0.58, 0.58, 0.42, 0.42]),
  ],
  'four-bricks': [
    'Bricks',
    photo([0, 0, 0.62, 0.5]),
    photo([0.62, 0, 0.38, 0.5]),
    photo([0, 0.5, 0.38, 0.5]),
    photo([0.38, 0.5, 0.62, 0.5]),
  ],
  'four-columns': [
    'Tall and wide columns',
    photo([0, 0, 0.5, 0.62]),
    photo([0, 0.62, 0.5, 0.38]),
    photo([0.5, 0, 0.5, 0.38]),
    photo([0.5, 0.38, 0.5, 0.62]),
  ],
  'four-small-grid': [
    'Small grid with caption',
    ...grid(2, 2, [0.14, 0.08, 0.72, 0.7]),
    text('caption', [0.14, 0.82, 0.72, 0.12], { align: 'center' }),
  ],
  'four-bleed': [
    'Edge to edge grid',
    fullBleed([0, 0, 0.5, 0.5]),
    fullBleed([0.5, 0, 0.5, 0.5]),
    fullBleed([0, 0.5, 0.5, 0.5]),
    fullBleed([0.5, 0.5, 0.5, 0.5]),
  ],
  'four-bands': [
    'Wide, pair, wide',
    photo([0, 0, 1, 0.34]),
    ...grid(2, 1, [0, 0.34, 1, 0.32]),
    photo([0, 0.66, 1, 0.34]),
  ],
  'four-bleed-top': [
    'Edge to edge above three',
    fullBleed([0, 0, 1, 0.66]),
    ...grid(3, 1, [0, 0.66, 1, 0.34]),
  ],
})

const five = makeLayouts('page', {
  'five-center': [
    'Center with four',
    photo([0, 0, 0.64, 0.34]),
    photo([0.64, 0, 0.36, 0.66]),
    photo([0, 0.34, 0.36, 0.66]),
    photo([0.36, 0.34, 0.28, 0.32]),
    photo([0.36, 0.66, 0.64, 0.34]),
  ],
  'five-two-three': [
    'Two over three',
    ...grid(2, 1, [0, 0, 1, 0.58]),
    ...grid(3, 1, [0, 0.58, 1, 0.42]),
  ],
  'five-three-two': [
    'Three over two',
    ...grid(3, 1, [0, 0, 1, 0.42]),
    ...grid(2, 1, [0, 0.42, 1, 0.58]),
  ],
  'five-large-top': [
    'One large, four below',
    photo([0, 0, 1, 0.72]),
    ...grid(4, 1, [0, 0.72, 1, 0.28]),
  ],
  'five-large-left': [
    'One tall, four beside',
    photo([0, 0, 0.5, 1]),
    ...grid(2, 2, [0.5, 0, 0.5, 1]),
  ],
  'five-large-grid': [
    'One large in a grid',
    photo([0, 0, 0.66, 0.66]),
    ...grid(1, 2, [0.66, 0, 0.34, 0.66]),
    photo([0, 0.66, 0.5, 0.34]),
    photo([0.5, 0.66, 0.5, 0.34]),
  ],
  'five-wide-top': [
    'One wide, two pairs',
    photo([0, 0, 1, 0.36]),
    ...grid(2, 2, [0, 0.36, 1, 0.64]),
  ],
  'five-columns': [
    'Two beside three',
    ...grid(1, 2, [0, 0, 0.5, 1]),
    ...grid(1, 3, [0.5, 0, 0.5, 1]),
  ],
  'five-bleed-top': [
    'Edge to edge above four',
    fullBleed([0, 0, 1, 0.5]),
    ...grid(2, 2, [0, 0.5, 1, 0.5]),
  ],
  'five-story': [
    'Five above words',
    ...grid(2, 1, [0, 0, 1, 0.4]),
    ...grid(3, 1, [0, 0.4, 1, 0.28]),
    text('body', [0, 0.73, 1, 0.27], { columns: 2 }),
  ],
})

const six = makeLayouts('page', {
  'six-wide-grid': ['Three by two', ...grid(3, 2)],
  'six-tall-grid': ['Two by three', ...grid(2, 3)],
  'six-contact-strip': [
    'Contact strip with a large photo',
    fullBleed([0, 0, 1, 0.72]),
    ...grid(5, 1, [0, 0.78, 1, 0.17]),
  ],
  'six-corner': [
    'Large corner with five',
    photo([0, 0, 2 / 3, 2 / 3]),
    ...grid(1, 2, [2 / 3, 0, 1 / 3, 2 / 3]),
    ...grid(3, 1, [0, 2 / 3, 1, 1 / 3]),
  ],
  'six-rows': [
    'Three uneven rows',
    photo([0, 0, 0.62, 1 / 3]),
    photo([0.62, 0, 0.38, 1 / 3]),
    photo([0, 1 / 3, 0.38, 1 / 3]),
    photo([0.38, 1 / 3, 0.62, 1 / 3]),
    photo([0, 2 / 3, 0.62, 1 / 3]),
    photo([0.62, 2 / 3, 0.38, 1 / 3]),
  ],
  'six-columns': [
    'Two uneven columns',
    photo([0, 0, 0.5, 0.42]),
    photo([0, 0.42, 0.5, 0.29]),
    photo([0, 0.71, 0.5, 0.29]),
    photo([0.5, 0, 0.5, 0.29]),
    photo([0.5, 0.29, 0.5, 0.29]),
    photo([0.5, 0.58, 0.5, 0.42]),
  ],
  'six-side': [
    'Two large, four beside',
    ...grid(1, 2, [0, 0, 0.64, 1]),
    ...grid(1, 4, [0.64, 0, 0.36, 1]),
  ],
  'six-tall-top': [
    'Two tall, four below',
    ...grid(2, 1, [0, 0, 1, 0.56]),
    ...grid(2, 2, [0, 0.56, 1, 0.44]),
  ],
  'six-story': [
    'Six above words',
    ...grid(3, 2, [0, 0, 1, 0.64]),
    text('body', [0, 0.69, 1, 0.31], { columns: 2 }),
  ],
})

const many = makeLayouts('page', {
  'seven-mosaic': [
    'Mosaic of seven',
    ...grid(3, 1, [0, 0, 1, 0.3]),
    photo([0, 0.3, 0.6, 0.4]),
    photo([0.6, 0.3, 0.4, 0.4]),
    ...grid(2, 1, [0, 0.7, 1, 0.3]),
  ],
  'seven-large': ['One large with six', photo([0, 0, 1, 0.5]), ...grid(3, 2, [0, 0.5, 1, 0.5])],
  'eight-mosaic': [
    'Mosaic of eight',
    ...grid(3, 1, [0, 0, 1, 0.31]),
    photo([0, 0.31, 0.5, 0.38]),
    photo([0.5, 0.31, 0.5, 0.38]),
    ...grid(3, 1, [0, 0.69, 1, 0.31]),
  ],
  'eight-grid': ['Two by four', ...grid(2, 4)],
  'nine-grid': ['Three by three', ...grid(3, 3)],
  'nine-rows': [
    'Rows of two, three, four',
    ...grid(2, 1, [0, 0, 1, 0.44]),
    ...grid(3, 1, [0, 0.44, 1, 0.32]),
    ...grid(4, 1, [0, 0.76, 1, 0.24]),
  ],
})

const contact = makeLayouts('page', {
  'ten-contact': [
    'Contact sheet of ten',
    ...grid(3, 1, [0, 0, 1, 0.28]),
    ...grid(2, 1, [0, 0.28, 1, 0.44]),
    ...grid(5, 1, [0, 0.72, 1, 0.2]),
    text('caption', [0, 0.94, 1, 0.06]),
  ],
  'twelve-contact': ['Contact sheet of twelve', ...grid(3, 4)],
  'fifteen-contact': ['Contact sheet of fifteen', ...grid(3, 5)],
  'sixteen-contact': ['Contact sheet of sixteen', ...grid(4, 4)],
})

export const pageLayouts = [
  ...words,
  ...one,
  ...two,
  ...three,
  ...four,
  ...five,
  ...six,
  ...many,
  ...contact,
]

export const blankLayout = findLayout(pageLayouts, 'blank')!
