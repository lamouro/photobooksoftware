import type {
  Book,
  BookSpec,
  CoverType,
  NotebookSizeId,
  Paper,
  PhotoSizeId,
  PrinterProfile,
  SizeId,
  TradeSizeId,
} from './book.ts'
import { newId } from './create.ts'
import { isTrade } from './limits.ts'
import { toPoints } from './units.ts'
import { isProfile } from './valid.ts'

type Size = { width: number; height: number }
export type BookSize<Id extends SizeId = SizeId> = {
  id: Id
  name: string
  trim: Size
  board: Size | null
  covers: CoverType[]
}

const inches = (width: number, height: number): Size => ({
  width: toPoints(width, 'in'),
  height: toPoints(height, 'in'),
})
const hardCovers: CoverType[] = ['hardcover', 'dustjacket', 'layflat']
const allCovers: CoverType[] = ['softcover', ...hardCovers]

const tradeCovers: CoverType[] = ['softcover', 'hardcover', 'dustjacket']

export const bookSizes: BookSize<PhotoSizeId>[] = [
  { id: '5x5', name: '5 × 5 in', trim: inches(5, 5), board: null, covers: ['softcover'] },
  { id: '7x7', name: '7 × 7 in', trim: inches(6.75, 6.63), board: inches(7, 7), covers: allCovers },
  {
    id: '8x10',
    name: '8 × 10 in portrait',
    trim: inches(8, 10),
    board: inches(8.25, 10.25),
    covers: allCovers,
  },
  {
    id: '10x8',
    name: '10 × 8 in landscape',
    trim: inches(9.5, 8),
    board: inches(9.75, 8.25),
    covers: allCovers,
  },
  {
    id: '12x12',
    name: '12 × 12 in',
    trim: inches(11.75, 11.75),
    board: inches(12, 12),
    covers: hardCovers,
  },
  {
    id: '13x11',
    name: '13 × 11 in landscape',
    trim: inches(12.5, 10.63),
    board: inches(12.75, 10.88),
    covers: hardCovers,
  },
]

const tradeSize = (id: TradeSizeId, width: number, height: number): BookSize<TradeSizeId> => ({
  id,
  name: `Trade ${width} by ${height} in`,
  trim: inches(width, height),
  board: inches(width + 0.25, height + 0.25),
  covers: tradeCovers,
})
export const tradeSizes: BookSize<TradeSizeId>[] = [
  tradeSize('trade-5x8', 5, 8),
  tradeSize('trade-6x9', 6, 9),
  tradeSize('trade-8x10', 8, 10),
]

const magazineSize: BookSize = {
  id: 'magazine',
  name: 'Magazine, 8.5 × 11 in',
  trim: inches(8.5, 11),
  board: null,
  covers: ['softcover'],
}

const notebookSize = (
  id: NotebookSizeId,
  name: string,
  width: number,
  height: number,
): BookSize => ({
  id,
  name,
  trim: inches(width, height),
  board: null,
  covers: ['softcover', 'hardcover', 'dustjacket'],
})

export const wallSizes = [
  [8, 10],
  [11, 14],
  [16, 20],
  [18, 24],
  [20, 30],
  [24, 36],
] as const
export const wallSides = { least: 6, most: 60 }

export const otherSizes: BookSize[] = [
  { id: 'wall', name: 'Wall art', trim: inches(16, 20), board: null, covers: ['softcover'] },
  magazineSize,
  notebookSize('notebook-5x8', 'Small notebook', 5, 8),
  notebookSize('notebook-6x9', 'Medium notebook', 6, 9),
  notebookSize('notebook-8x10', 'Large notebook', 8, 10),
]

export const resizableSizes: BookSize[] = [...bookSizes, ...tradeSizes]
const allSizes = [...resizableSizes, ...otherSizes]

export const sizeOf = (id: SizeId): BookSize => allSizes.find((size) => size.id === id)!

export const canResize = ({ size }: Pick<BookSpec, 'size'>): boolean =>
  resizableSizes.some(({ id }) => id === size)

export const papersFor = (cover: CoverType, size?: SizeId): Paper[] => {
  if (size && isTrade(size)) return ['standard']
  return cover === 'layflat' ? ['layflat'] : ['standard', 'premium']
}

const blurbStyle = 'blurb-style'
const eighth = toPoints(0.125, 'in')
const profile = (id: string, name: string, change: Partial<PrinterProfile>): PrinterProfile => ({
  id,
  name,
  exportedPage: null,
  bleed: { top: eighth, bottom: eighth, outside: eighth, inside: 0 },
  safeMargin: toPoints(0.25, 'in'),
  hardcoverSafeMargin: toPoints(1, 'in'),
  exportedCover: null,
  spineWidth: null,
  flapWidth: null,
  hingeWidth: null,
  coverWrap: null,
  enteredFor: null,
  color: 'cmyk',
  pageFileLimit: 2_000_000_000,
  coverFileLimit: 90_000_000,
  spreads: false,
  cropMarks: false,
  ...change,
})

export const includedProfiles: PrinterProfile[] = [
  profile(blurbStyle, 'Blurb-style photo book', { bookPrinter: true }),
  profile('generic', 'Generic print shop', {
    bleed: { top: eighth, bottom: eighth, outside: eighth, inside: eighth },
  }),
  profile('home', 'Home printer', {
    bleed: { top: 0, bottom: 0, outside: 0, inside: 0 },
    color: 'rgb',
  }),
  profile('custom', 'Custom', {}),
]

export const isBookPrinter = ({ id, bookPrinter = false }: PrinterProfile): boolean =>
  bookPrinter || id === blurbStyle

export const hasCropMarks = (from: PrinterProfile): boolean =>
  from.cropMarks && !isBookPrinter(from)

export const duplicateProfile = (from: PrinterProfile): PrinterProfile => ({
  ...from,
  id: newId(),
  name: `${from.name} copy`,
})

export const writeProfile = (from: PrinterProfile): string =>
  JSON.stringify({ printerProfile: 1, profile: from }, null, 2)

export function readProfile(text: string): PrinterProfile | null {
  try {
    const { printerProfile, profile: found } = JSON.parse(text) as Record<string, unknown>
    return printerProfile === 1 && isProfile(found) ? found : null
  } catch {
    return null
  }
}

export type SpecChoices = Pick<BookSpec, 'size' | 'cover' | 'paper' | 'profile' | 'inside'> & {
  trim?: Size
}

type Measured = NonNullable<PrinterProfile['measuredFor']>

const isSameBook = (from: Measured | undefined, { size, cover }: Measured): boolean =>
  !from || (from.size === size && from.cover === cover)

export function profileFor(
  chosen: PrinterProfile,
  { size, cover }: Measured,
  from: Measured | undefined = chosen.measuredFor,
): PrinterProfile {
  if (isSameBook(from, { size, cover })) return chosen
  return {
    ...chosen,
    ...(from?.size !== size && { exportedPage: null }),
    exportedCover: null,
    spineWidth: null,
    enteredFor: null,
    measuredFor: { size, cover },
  }
}

export function makeSpec({
  size,
  cover,
  paper,
  profile: chosen,
  inside,
  trim: own,
}: SpecChoices): BookSpec {
  const { trim: usual, covers, name } = sizeOf(size)
  const trim = (size === 'wall' && own) || usual
  if (!covers.includes(cover)) throw new Error(`A ${name} book has no ${cover} cover`)
  if (!papersFor(cover, size).includes(paper))
    throw new Error(`A ${cover} book has no ${paper} paper`)
  const isMono = isTrade(size) && inside === 'mono'
  return {
    size,
    trim,
    cover,
    paper,
    profile: profileFor(chosen, { size, cover }),
    ...(isMono && { inside }),
  }
}

export function fitChoices<T extends Omit<SpecChoices, 'profile'>>(choices: T): T {
  const { covers } = sizeOf(choices.size)
  const cover = covers.includes(choices.cover) ? choices.cover : covers[0]!
  const papers = papersFor(cover, choices.size)
  const paper = papers.includes(choices.paper) ? choices.paper : papers[0]!
  return { ...choices, cover, paper }
}

export function exportedPage({ trim, profile: { exportedPage: entered, bleed } }: BookSpec) {
  return entered
    ? { ...entered, isEstimate: false }
    : {
        width: trim.width + bleed.inside + bleed.outside,
        height: trim.height + bleed.top + bleed.bottom,
        isEstimate: true,
      }
}

const sheetThickness: Record<Paper, number> = {
  standard: toPoints(0.0055, 'in'),
  premium: toPoints(0.0078, 'in'),
  layflat: toPoints(0.016, 'in'),
}
const boardAllowance: Record<CoverType, number> = {
  softcover: toPoints(0.02, 'in'),
  hardcover: toPoints(0.2, 'in'),
  dustjacket: toPoints(0.2, 'in'),
  layflat: toPoints(0.2, 'in'),
}

const tradeSheet = toPoints(2 * 0.002252, 'in')
const tradeBoards = toPoints(0.187, 'in')

export function spineEstimate(
  { cover, paper, size }: Pick<BookSpec, 'cover' | 'paper'> & Partial<Pick<BookSpec, 'size'>>,
  pages: number,
): number {
  if (size && isTrade(size)) {
    return (pages * tradeSheet) / 2 + (cover === 'softcover' ? 0 : tradeBoards)
  }
  return (pages * sheetThickness[paper]) / 2 + boardAllowance[cover]
}

export function isMeasuredFor(spec: BookSpec, pages: number): boolean {
  const { enteredFor, measuredFor } = spec.profile
  const isSameBlock = enteredFor?.pages === pages && enteredFor.paper === spec.paper
  return isSameBook(measuredFor, spec) && (!enteredFor || isSameBlock)
}

export function coverMeasurements({ spec, pages }: Book): 'missing' | 'outOfDate' | 'current' {
  const { enteredFor, spineWidth, exportedCover } = spec.profile
  if (!enteredFor || spineWidth === null || !exportedCover) return 'missing'
  return isMeasuredFor(spec, pages.length) ? 'current' : 'outOfDate'
}

export const coverParts: Record<CoverType, ('flapWidth' | 'hingeWidth' | 'coverWrap')[]> = {
  softcover: [],
  hardcover: ['hingeWidth', 'coverWrap'],
  dustjacket: ['flapWidth'],
  layflat: ['hingeWidth', 'coverWrap'],
}
