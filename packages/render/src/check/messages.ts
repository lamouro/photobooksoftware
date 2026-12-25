const listed = (pages: string[]) =>
  pages.length < 2 ? pages.join() : `${pages.slice(0, -1).join(', ')} and ${pages.at(-1)}`

export const names = {
  book: 'Whole book',
  cover: 'Cover',
  inside: 'Inside cover',
  page: (number: number) => `Page ${number}`,
}

export const fixNames = {
  growBox: 'Grow box',
  shrinkText: 'Shrink text',
  smallerFrame: 'Make frame smaller',
  extend: 'Extend to bleed',
}

const sentences = {
  pageCount: (problem: string) => `${problem}.`,
  photoMissing: (name: string) =>
    `“${name}” can’t be found at full size, so the book can’t be printed yet.`,
  pagesWrong:
    'The page measurements are smaller than the trimmed page. Enter them again from your printer.',
  coverWrong: 'The cover measurements are too small for this book. Enter them again.',
  coverOutOfDate:
    'The page count or paper has changed since the cover was measured. Get the new size before making the cover file.',
  pagesEstimated: 'The page size is still an estimate. Enter the numbers from your printer.',
  coverEstimated:
    'The cover and spine sizes are still estimates. Enter the numbers from your printer.',
  fontMissing: (family: string) => `The font ${family} isn’t available. Choose another font.`,
  fontLocked: (family: string) =>
    `The font ${family} can’t be put in a print file. Choose another font.`,
  overflow: 'This text is longer than its box.',
  poorPhoto: (density: number) =>
    `This photo is small for this space and may look soft in print. It has ${density} DPI.`,
  fairPhoto: (density: number) => `This photo may look a little soft in print (${density} DPI).`,
  textAtEdge: 'This text is very close to an edge and may be cut off.',
  textAtFold: 'This text runs into the fold.',
  faceCut: 'A face in this photo is partly cut off by its frame.',
  faceAtEdge: 'A face in this photo is very close to an edge and may be cut off.',
  faceAtFold: 'A face in this photo runs into the fold.',
  shortOfBleed:
    'This stops at the edge of the page. A thin white line can show there. Extend it to the bleed, the edge that gets cut off.',
  emptyFrame: 'This frame has no photo.',
  emptyText: 'This text box is empty.',
  sampleText: 'This is still the sample text.',
  smallText: (size: number) => `This text is ${size} pt. Under 6 pt it is hard to read in print.`,
  thinLine: 'This line is thinner than 0.25 pt and may not show in print.',
  lowContrast: 'This text is hard to see against what is behind it.',
  duller: 'These colors will look duller in print than on the screen.',
  dullerPhoto: 'The bright colors in this photo will look duller in print than on the screen.',
  repeated: (name: string, pages: string[]) => `“${name}” is on pages ${listed(pages)}.`,
  hidden: 'This is hidden and won’t print.',
  blank: 'This page is blank.',
  aiText: 'This text was written by AI and hasn’t been changed since.',
  substituted: (characters: string) =>
    `${characters} ${characters.includes(' ') ? 'aren’t' : 'isn’t'} in this font, so another font is used.`,
  emoji: (characters: string[]) =>
    `${characters.join(', ')} ${characters.length > 1 ? 'print as pictures' : 'prints as a picture'}, not as text.`,
  missingCharacter: (characters: string) =>
    `${characters} can’t be drawn with the fonts in the app. Look at how this prints.`,
}

export type Message = { key: string; facts: unknown[]; text: string }
type Told<Sentence> = Sentence extends (...facts: infer Facts) => string
  ? (...facts: Facts) => Message
  : Message

export const messages = Object.fromEntries(
  Object.entries(sentences).map(([key, sentence]) => [
    key,
    typeof sentence === 'string'
      ? { key, facts: [], text: sentence }
      : (...facts: never[]) => ({
          key,
          facts,
          text: (sentence as (...all: never[]) => string)(...facts),
        }),
  ]),
) as unknown as { [Key in keyof typeof sentences]: Told<(typeof sentences)[Key]> }

export const formerText = ({ key, facts, text }: Message): string =>
  key === 'poorPhoto'
    ? `This photo is small for this space and will look soft in print (${String(facts[0])} DPI).`
    : text
