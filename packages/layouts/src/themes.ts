import {
  type Background,
  type Color,
  type Id,
  type ParagraphLook,
  startingStyles,
  type TextLook,
  type TextStyle,
  type Theme,
} from '@photobook/core'

type Ink = [c: number, m: number, y: number, k: number]
type Palette = { paper: Ink; ink: Ink; soft: Ink; accent: Ink; tint: Ink }
type Words = Partial<
  Pick<TextLook, 'family' | 'weight' | 'italic' | 'size' | 'capitals' | 'letterSpacing'>
>
type StyleId =
  'title' | 'subtitle' | 'chapter' | 'heading' | 'body' | 'caption' | 'quote' | 'page-number'
type Design = {
  name: string
  palette: Palette
  display: Words
  text: Words
  small: Words
  styles?: Partial<Record<StyleId, Words & Partial<ParagraphLook>>>
  align?: ParagraphLook['align']
  accented?: StyleId[]
  frame?: Partial<Theme['frame']>
  pattern?: string
  gap: number
  margin: number
  layoutIds: Id[]
}

const color = ([c, m, y, k]: Ink): Color => ({ space: 'cmyk', c, m, y, k })
const white = color([0, 0, 0, 0])

const voices: Record<StyleId, 'display' | 'text' | 'small'> = {
  title: 'display',
  subtitle: 'text',
  chapter: 'display',
  heading: 'display',
  body: 'text',
  caption: 'small',
  quote: 'text',
  'page-number': 'small',
}
const quiet = new Set<string>(['subtitle', 'caption', 'page-number'])

function stylesFor(design: Design): TextStyle[] {
  const { palette, align = 'left', accented = ['chapter'], styles = {} } = design
  return startingStyles().map(({ id, name, text, paragraph }) => {
    const key = id as StyleId
    const voice = design[voices[key]]
    const {
      align: ownAlign,
      lineSpacing,
      firstLineIndent,
      spaceAfter,
      ...words
    } = styles[key] ?? {}
    const size =
      voices[key] === 'display'
        ? text.size
        : (voice.size ?? text.size) * (key === 'subtitle' ? 1.5 : 1)
    const base =
      voices[key] === 'text' && voice.size
        ? { size: key === 'quote' ? voice.size * 1.5 : size }
        : { size }
    const ink = accented.includes(key)
      ? palette.accent
      : quiet.has(key)
        ? palette.soft
        : palette.ink
    return {
      id,
      name,
      text: {
        ...text,
        weight: 400,
        ...voice,
        ...base,
        italic: key === 'quote' || (voice.italic ?? false),
        ...words,
        color: color(ink),
      },
      paragraph: {
        ...paragraph,
        ...(['title', 'subtitle', 'chapter'].includes(key) ? { align } : {}),
        ...(ownAlign ? { align: ownAlign } : {}),
        ...(lineSpacing ? { lineSpacing } : {}),
        ...(firstLineIndent ? { firstLineIndent } : {}),
        ...(spaceAfter === undefined ? {} : { spaceAfter }),
      },
    }
  })
}

const designs: Record<Id, Design> = {
  'plain-paper': {
    name: 'Plain Paper',
    palette: {
      paper: [0, 0, 0, 0],
      ink: [0, 0, 0, 90],
      soft: [0, 0, 0, 68],
      accent: [0, 0, 0, 89],
      tint: [0, 0, 0, 6],
    },
    display: { family: 'Lato', weight: 300 },
    text: { family: 'Lato', size: 10.5 },
    small: { family: 'Lato', size: 8.5 },
    styles: { heading: { weight: 700, size: 13 } },
    gap: 9,
    margin: 54,
    layoutIds: [
      'one-wide-margin',
      'one-page',
      'two-side-by-side',
      'two-columns',
      'three-large-top',
      'four-grid',
      'spread-facing',
    ],
  },
  'gallery-wall': {
    name: 'Gallery Wall',
    palette: {
      paper: [0, 0, 0, 0],
      ink: [0, 0, 0, 94],
      soft: [0, 0, 0, 70],
      accent: [0, 0, 0, 93],
      tint: [3, 2, 2, 4],
    },
    display: { family: 'Spectral', weight: 300 },
    text: { family: 'Spectral', size: 10.5 },
    small: { family: 'Lato', size: 7.5, letterSpacing: 20 },
    align: 'center',
    frame: { border: { width: 0.75, color: color([0, 0, 0, 85]), position: 'inside' } },
    gap: 18,
    margin: 54,
    layoutIds: [
      'one-wide-margin',
      'one-postcard',
      'two-side-by-side',
      'three-columns',
      'four-small-grid',
      'spread-gallery',
      'spread-facing',
    ],
  },
  'field-notes': {
    name: 'Field Notes',
    palette: {
      paper: [2, 4, 12, 0],
      ink: [20, 25, 35, 82],
      soft: [15, 25, 35, 62],
      accent: [25, 60, 70, 45],
      tint: [5, 8, 20, 4],
    },
    display: { family: 'Crimson Text', weight: 600 },
    text: { family: 'Crimson Text', size: 12 },
    small: { family: 'IBM Plex Mono', size: 7.5 },
    pattern: 'grid',
    gap: 9,
    margin: 40,
    layoutIds: [
      'one-offset',
      'one-story',
      'two-tall-small',
      'two-big-small',
      'three-offset',
      'four-uneven',
      'spread-stepping',
    ],
  },
  'night-drive': {
    name: 'Night Drive',
    palette: {
      paper: [60, 50, 45, 88],
      ink: [2, 2, 5, 5],
      soft: [8, 6, 8, 28],
      accent: [0, 28, 60, 4],
      tint: [55, 45, 40, 72],
    },
    display: { family: 'Poppins', weight: 600 },
    text: { family: 'Poppins', weight: 300, size: 10 },
    small: { family: 'Poppins', size: 8 },
    styles: { title: { letterSpacing: -10 } },
    gap: 5,
    margin: 27,
    layoutIds: [
      'one-full',
      'two-bleed-stacked',
      'two-bleed-columns',
      'three-bleed-top',
      'four-bleed',
      'four-bleed-top',
      'spread-full',
      'spread-hero-grid',
    ],
  },
  coastline: {
    name: 'Coastline',
    palette: {
      paper: [9, 4, 4, 1],
      ink: [55, 30, 20, 70],
      soft: [50, 28, 20, 52],
      accent: [70, 32, 20, 48],
      tint: [18, 8, 7, 3],
    },
    display: { family: 'Gilda Display' },
    text: { family: 'Lato', size: 10.5 },
    small: { family: 'Lato', size: 8.5 },
    gap: 12,
    margin: 48,
    layoutIds: [
      'one-horizon',
      'one-two-thirds',
      'two-stacked',
      'three-strips',
      'four-bands',
      'spread-panorama',
      'spread-wide-margin',
    ],
  },
  orchard: {
    name: 'Orchard',
    palette: {
      paper: [3, 2, 12, 0],
      ink: [50, 30, 55, 72],
      soft: [45, 25, 50, 50],
      accent: [60, 25, 70, 45],
      tint: [16, 4, 22, 1],
    },
    display: { family: 'Alice' },
    text: { family: 'Alice', size: 11 },
    small: { family: 'Lato', size: 8.5 },
    align: 'center',
    frame: { shape: 'rounded', cornerRadius: 4 },
    gap: 12,
    margin: 40,
    layoutIds: [
      'one-page',
      'one-oval',
      'two-big-small',
      'three-two-above',
      'four-bricks',
      'five-two-three',
      'spread-stepping',
    ],
  },
  'first-year': {
    name: 'First Year',
    palette: {
      paper: [0, 5, 7, 0],
      ink: [30, 45, 40, 68],
      soft: [25, 45, 40, 48],
      accent: [40, 55, 25, 38],
      tint: [0, 9, 11, 1],
    },
    display: { family: 'Caveat Brush' },
    text: { family: 'Poppins', weight: 300, size: 10.5 },
    small: { family: 'Caveat Brush', size: 13 },
    styles: { title: { size: 44 }, chapter: { size: 36 }, heading: { size: 20 } },
    align: 'center',
    frame: { shape: 'rounded', cornerRadius: 6 },
    pattern: 'dots',
    gap: 12,
    margin: 40,
    layoutIds: [
      'one-offset',
      'one-oval',
      'two-tall-small',
      'three-large-left',
      'four-small-grid',
      'six-tall-grid',
      'spread-hero-letter',
    ],
  },
  'long-table': {
    name: 'Long Table',
    palette: {
      paper: [4, 7, 14, 2],
      ink: [30, 45, 50, 76],
      soft: [25, 40, 45, 56],
      accent: [20, 75, 80, 38],
      tint: [8, 13, 24, 5],
    },
    display: { family: 'DM Serif Display' },
    text: { family: 'PT Serif', size: 10 },
    small: { family: 'PT Serif', size: 8.5, italic: true },
    gap: 7,
    margin: 36,
    layoutIds: [
      'one-two-thirds',
      'two-diagonal',
      'three-large-left',
      'four-uneven',
      'four-columns',
      'five-center',
      'six-rows',
      'seven-mosaic',
    ],
  },
  vows: {
    name: 'Vows',
    palette: {
      paper: [1, 2, 7, 0],
      ink: [15, 18, 25, 80],
      soft: [15, 20, 30, 60],
      accent: [20, 35, 50, 50],
      tint: [3, 5, 12, 2],
    },
    display: { family: 'Italiana', letterSpacing: 20 },
    text: { family: 'Cardo', size: 11 },
    small: { family: 'Cardo', size: 9, italic: true },
    styles: { title: { size: 42 }, chapter: { size: 34 }, heading: { size: 18 } },
    align: 'center',
    gap: 12,
    margin: 66,
    layoutIds: [
      'one-wide-margin',
      'one-postcard',
      'two-side-by-side',
      'two-columns',
      'three-large-top',
      'four-small-grid',
      'spread-wide-margin',
      'spread-hero-letter',
    ],
  },
  broadsheet: {
    name: 'Broadsheet',
    palette: {
      paper: [1, 1, 4, 2],
      ink: [0, 0, 0, 95],
      soft: [0, 0, 0, 72],
      accent: [10, 90, 80, 30],
      tint: [3, 3, 7, 6],
    },
    display: { family: 'Abril Fatface' },
    text: { family: 'PT Serif', size: 9.5 },
    small: { family: 'PT Serif', size: 8, italic: true },
    styles: {
      title: { size: 46, lineSpacing: 1.05 },
      chapter: { size: 38, lineSpacing: 1.05 },
      heading: { size: 20, lineSpacing: 1.1 },
      body: { align: 'justify', firstLineIndent: 10, spaceAfter: 0 },
    },
    accented: [],
    gap: 8,
    margin: 36,
    layoutIds: [
      'one-story',
      'two-story',
      'two-big-small',
      'three-large-top',
      'three-row',
      'four-large-top',
      'five-large-top',
      'spread-two-thirds',
    ],
  },
  snapshots: {
    name: 'Snapshots',
    palette: {
      paper: [8, 8, 14, 9],
      ink: [25, 25, 30, 82],
      soft: [25, 25, 30, 62],
      accent: [75, 40, 25, 54],
      tint: [13, 13, 20, 14],
    },
    display: { family: 'Poppins', weight: 500 },
    text: { family: 'Poppins', size: 9.5 },
    small: { family: 'Poppins', size: 8 },
    frame: {
      border: { width: 5, color: white, position: 'inside' },
      shadow: { kind: 'soft', opacity: 0.22 },
    },
    gap: 9,
    margin: 30,
    layoutIds: [
      'two-overlap',
      'three-stair',
      'four-grid',
      'six-wide-grid',
      'eight-grid',
      'nine-grid',
      'twelve-contact',
      'spread-large-seven',
    ],
  },
  monograph: {
    name: 'Monograph',
    palette: {
      paper: [0, 0, 0, 0],
      ink: [0, 0, 0, 100],
      soft: [0, 0, 0, 75],
      accent: [0, 0, 0, 99],
      tint: [0, 0, 0, 10],
    },
    display: { family: 'IBM Plex Mono', weight: 400 },
    text: { family: 'IBM Plex Mono', weight: 300, size: 8 },
    small: { family: 'IBM Plex Mono', weight: 300, size: 6.5 },
    styles: { title: { size: 20 }, chapter: { size: 15 }, heading: { size: 9, weight: 600 } },
    gap: 5,
    margin: 45,
    layoutIds: [
      'one-full',
      'one-page',
      'one-horizon',
      'two-columns',
      'two-stacked',
      'three-strips',
      'four-grid',
      'spread-full',
      'spread-wide-margin',
    ],
  },
}

export const themes: Theme[] = Object.entries(designs).map(([id, design]) => {
  const { name, palette, frame, pattern, gap, margin, layoutIds } = design
  const [paper, tint] = [color(palette.paper), color(palette.tint)]
  const background: Background = pattern
    ? { kind: 'pattern', pattern, colors: [paper, tint] }
    : { kind: 'color', color: paper }
  return {
    id,
    name,
    colors: [palette.paper, palette.ink, palette.soft, palette.accent, palette.tint].map(color),
    background,
    frame: { shape: 'rectangle', cornerRadius: 0, border: null, shadow: null, ...frame },
    gap,
    margin,
    layoutIds,
    styles: stylesFor(design),
  }
})
