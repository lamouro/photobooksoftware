import type { Book } from '@photobook/core'
import type { ExportChoices, ExportReply, HomeLayout, PageRange } from '../../shared/exports.ts'

type Kind = ExportChoices['kind']
type Failed = Extract<ExportReply, { kind: 'failed' }>

const photos = (count: number) => (count === 1 ? '1 photo' : `${count} photos`)

function failure(problem: Failed, book: Book): string {
  switch (problem.reason) {
    case 'missingPhoto': {
      const name = book.photos[problem.photoId]?.name ?? 'A photo'
      return `“${name}” can’t be found at full size. Find the photo, then export again.`
    }
    case 'tooLarge':
      return `${problem.file} is larger than the printer accepts. Use fewer pages or fewer large photos.`
    case 'inspection':
      return `${problem.file} didn’t come out like the book, so it wasn’t kept. Try again.`
    case 'profile':
      return 'The color profile can’t be used for printing. Choose another one in Settings.'
    case 'full':
      return 'There’s no space left on this drive. Free some space or choose another folder.'
    case 'cannotWrite':
      return 'The files can’t be saved in this folder. Choose another folder.'
    default:
      return 'Something went wrong and nothing was saved. Try again.'
  }
}

export const exportText = {
  title: 'Export',
  what: 'What is it for?',
  choices: {
    print: ['Print at a book printer', 'PDF files for the pages and the cover'],
    illustrator: ['Open in Illustrator', 'A folder with a PDF, a script and the photos'],
    share: ['Share or proof', 'One smaller PDF to send or read'],
    pictures: ['Pictures', 'A JPG or PNG of each page or spread'],
    ebook: ['E-book', 'An EPUB file whose pages look like the book'],
    wall: ['Print as wall art', 'One file with the edges ready to fold'],
    copy: ['Move to another PC', 'A complete copy of the book with all photos'],
  } satisfies Record<Kind, [string, string]>,
  summary: (choices: ExportChoices, pages: number) => {
    const across = pages === 1 ? '1 page' : `${pages} pages`
    switch (choices.kind) {
      case 'print':
        return choices.cover
          ? `Makes pages.pdf with ${across}, cover.pdf and order-notes.txt.`
          : `Makes pages.pdf with ${across} and order-notes.txt, without the cover.`
      case 'illustrator':
        return `Makes one folder with ${across} and the photos.`
      case 'share':
        return `Makes one PDF with ${across}${choices.spreads ? ', shown as spreads' : ''}.`
      case 'pictures':
        return `Makes ${choices.format.toUpperCase()} pictures of ${across} at ${choices.density} DPI.`
      case 'ebook':
        return `Makes one EPUB file with ${across}.`
      case 'wall':
        return `Makes one ${choices.format.toUpperCase()} file with the picture and its edges.`
      default:
        return 'Makes one book file that holds every photo at full size.'
    }
  },
  more: 'More options',
  range: 'Pages',
  whole: 'Whole book',
  some: 'Some pages',
  from: 'From page',
  to: 'To page',
  badRange: (pages: number) => `Choose pages between 1 and ${pages}, the first one first.`,
  embed: 'Embed the photos in the Illustrator file',
  embedHelp: 'The file gets larger, but works without the photos folder.',
  shape: 'Show as',
  single: 'Single pages',
  spreads: 'Spreads',
  watermark: 'Watermark',
  watermarkHelp: 'Light text across every page. Leave it empty for none.',
  format: 'Format',
  density: 'Sharpness',
  dpi: (value: number) => `${value} DPI`,
  folder: 'Saves in',
  change: 'Change folder',
  checking: 'Checking your book',
  checkFailed: 'The book check couldn’t finish. Look through the preview before you print.',
  blocked: (count: number) =>
    count === 1
      ? 'Fix 1 problem before printing this book.'
      : `Fix ${count} problems before printing this book.`,
  missing: (count: number) =>
    `${photos(count)} can’t be found at full size, so the book can’t be printed yet.`,
  findPhotos: 'Find photos',
  showPages: 'Show pages',
  noCover:
    'The cover will be left out, because its measurements aren’t ready. You can export it later.',
  showCheck: 'Open the check',
  start: 'Export',
  cancel: 'Cancel',
  stopping: 'Cancelling',
  close: 'Close',
  back: 'Back',
  again: 'Try again',
  working: 'Making the files',
  progress: (done: number, total: number) =>
    total ? `${Math.floor((100 * done) / total)}% done` : 'Getting ready',
  stillWorking: 'The files aren’t finished yet',
  closeWhen: 'Wait for them, or cancel and close this book now.',
  cancelAndClose: 'Cancel and close',
  waitAndClose: 'Wait, then close',
  keepWorking: 'Nothing is added to your folder until every file is finished.',
  done: {
    print: 'Your book is ready to send to a printer.',
    illustrator: 'Your Illustrator folder is ready.',
    share: 'Your PDF is ready to share.',
    pictures: 'Your pictures are ready.',
    ebook: 'Your e-book is ready.',
    wall: 'Your wall art is ready to send to a printer.',
    copy: 'Your complete copy is ready.',
  } satisfies Record<Kind, string>,
  pagesReady: 'Your pages are ready.',
  coverLeftOut: 'The cover was left out. Enter its measurements, then export again.',
  lostPhotos: (count: number) =>
    `${photos(count)} couldn’t be found at full size, so the copy has the smaller version.`,
  files: 'Files',
  moreFiles: (count: number) => `and ${count} more`,
  showFiles: 'Show files',
  next: 'What next',
  cancelled: 'Export cancelled. No files were made.',
  notSaved: 'Your last change couldn’t be saved, so nothing was exported. Try again.',
  failure,
}

export const printText = {
  title: 'Send to a printer',
  files: '1. Your files',
  noFiles: 'Export the print files first. They will be listed here.',
  makeFiles: 'Export print files',
  showFiles: 'Show in folder',
  choices: '2. Choose these at the printer',
  upload: '3. Upload the files',
  uploadHelp: 'The printer’s upload page opens in your browser. You place the order there.',
  otherPrinter: 'Open your printer’s website and upload the files there.',
  openUpload: 'Open upload page',
  uploadFailed: 'The browser didn’t open. Open your printer’s website yourself.',
  look: '4. Look at these in the printer’s preview',
  lookAt: [
    ['Edges', 'Nothing important is close to where the paper is cut.'],
    ['Spine', 'The title sits in the middle of the spine.'],
    ['Fold', 'No face or word disappears where two pages meet.'],
  ],
  order: '5. Note your order',
  number: 'Order number',
  placedOn: 'Order date',
  add: 'Save order',
  remove: (number: string) => `Remove order ${number}`,
  close: 'Close',
}

export const homeText = {
  title: 'Print at home',
  layout: 'How should it print?',
  layouts: {
    fit: ['One page per sheet', 'Each page is scaled to fit the paper'],
    booklet: ['Booklet', 'Pages in folding order, two on each side'],
    twoUp: ['Two pages per sheet', 'A quick proof that saves paper'],
  } satisfies Record<HomeLayout, [string, string]>,
  booklet: 'Print on both sides and flip on the short edge. Then fold the stack in the middle.',
  start: 'Print',
  working: 'Getting the pages ready',
  printed: 'The pages were sent to your printer.',
  cancelled: 'Printing was cancelled.',
  notSaved: 'Your last change couldn’t be saved, so nothing was printed. Try again.',
}

export const pagesOf = (range: PageRange | null, pages: number): number =>
  range ? range.to - range.from + 1 : pages
