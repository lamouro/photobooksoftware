import type { SaveFailure, SizeId } from '@photobook/core'
import type { LeftOut } from '@photobook/text'
import type { NotOpened } from '../shared/books.ts'
import type { ChangedBook } from '../shared/home.ts'
import type { ImportSummary, SkipReason } from '../shared/photos.ts'

const count = (amount: number, one: string, many = `${one}s`) =>
  `${amount.toLocaleString('en')} ${amount === 1 ? one : many}`
const list = new Intl.ListFormat('en')
const timeOf = (time: number | string) =>
  new Date(time).toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
const dateOf = (time: number | string) =>
  new Date(time).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' })

const sizes: Record<SizeId, string> = {
  '5x5': '5 × 5 in',
  '7x7': '7 × 7 in',
  '8x10': '8 × 10 in',
  '10x8': '10 × 8 in',
  '12x12': '12 × 12 in',
  '13x11': '13 × 11 in',
  'trade-5x8': '5 × 8 in',
  'trade-6x9': '6 × 9 in',
  'trade-8x10': '8 × 10 in',
  magazine: 'Magazine',
  'notebook-5x8': 'Notebook, 5 × 8 in',
  'notebook-6x9': 'Notebook, 6 × 9 in',
  'notebook-8x10': 'Notebook, 8 × 10 in',
  wall: 'Wall art',
}

const notOpened: Record<Exclude<NotOpened['reason'], 'alreadyOpen' | 'newer'>, string> = {
  missing: 'This book was moved or deleted.',
  notABook: 'This file is not a photo book.',
  damaged:
    'This book’s file is damaged and there is no backup to open. The file was left as it is.',
  cannotOpen:
    'This book can’t be opened. Check that the drive is connected and that you may read it.',
  full: 'There’s no space left on this drive, so the book can’t be opened.',
}

const notRestored: Partial<Record<NotOpened['reason'], string>> = {
  damaged: 'This backup is damaged. Choose another one.',
  full: 'There’s no space left on this drive, so the backup can’t be opened.',
}

const skipReasons: Record<SkipReason, string> = {
  unreadable: 'It couldn’t be opened',
  empty: 'The file is empty',
  damaged: 'The file is damaged',
  'not-a-photo': 'It isn’t a photo',
  video: 'Videos can’t be printed',
  document: 'Documents aren’t accepted as photos',
  'raw-preview': 'The picture inside this camera file is too small',
  'too-large': 'The photo is too large to open',
  link: 'It’s a link to a file somewhere else',
  unsafe: 'It isn’t safe to unpack',
  'no-file': 'It isn’t saved on this PC. Save it to a folder, then add it from there.',
}

const notSaved: Record<SaveFailure, string> = {
  full: 'There’s no space left on this drive, so your last change isn’t saved yet.',
  moved: 'This book’s file was moved. Your work is safe in memory.',
  changedElsewhere:
    'This book’s file was changed by another program, so your last change isn’t saved yet.',
  viewing: 'This book is open for viewing only, so your change isn’t saved.',
  failed: 'Your last change couldn’t be saved yet.',
}

const notChanged: Record<Exclude<ChangedBook, 'done'>, string> = {
  incomplete:
    'The copy was made, but some photos couldn’t be copied into it. Keep the first book, and find its missing photos there.',
  open: 'This book is open. Close its window, then try again.',
  missing: 'This book was moved or deleted.',
  full: 'There’s no space left on this drive, so nothing was changed.',
  failed: 'This book can’t be changed here. Check that you may write to its folder.',
}

function imported({ added, duplicates, skipped, cancelled, failure }: ImportSummary): string {
  const videos = skipped.filter(({ reason }) => reason === 'video').length
  const unreadable = skipped.length - videos
  if (failure) {
    const why =
      failure === 'full'
        ? 'There’s no space left on this drive, so adding photos stopped.'
        : 'Adding photos stopped because the book couldn’t be saved.'
    return `${why} ${count(added, 'photo')} added.`
  }
  const isOnlyUnreadable = unreadable && added && !duplicates && !videos && !cancelled
  if (isOnlyUnreadable) {
    return `${count(unreadable, 'photo')} couldn’t be read. The other ${added.toLocaleString('en')} ${added === 1 ? 'is' : 'are'} ready.`
  }
  const parts = [
    `${added.toLocaleString('en')} added`,
    ...(duplicates ? [`${duplicates.toLocaleString('en')} already here`] : []),
    ...(unreadable ? [`${unreadable.toLocaleString('en')} couldn’t be read`] : []),
    ...(videos ? [`${count(videos, 'video')} skipped`] : []),
    ...(cancelled ? [`${cancelled.toLocaleString('en')} not added because you cancelled`] : []),
  ]
  return parts.join(', ')
}

export const text = {
  count,
  timeOf,
  dateOf,
  sizes,
  cancel: 'Cancel',
  close: 'Close',
  back: 'Back',
  gotIt: 'Got it',
  tryAgain: 'Try again',
  saveElsewhere: 'Save somewhere else',
  findBook: 'Find it',
  saveNewCopy: 'Save a new copy',

  home: 'Home',
  newBook: 'New book',
  openBook: 'Open book',
  settings: 'Settings',
  makeFirstBook: 'Make your first book',
  firstBook: 'Choose a size, add your photos and arrange them on the pages.',
  trySample: 'Try the sample book',
  recentBooks: 'Recent books',
  version: (version: string) => `Version ${version}`,
  pages: (pages: number) => count(pages, 'page'),
  opened: (time: number) => `Opened ${dateOf(time)}`,
  movedOrDeleted: 'Moved or deleted',
  find: 'Find',
  moreFor: (title: string) => `More for ${title}`,
  open: 'Open',
  rename: 'Rename',
  duplicate: 'Duplicate',
  showInFolder: 'Show in folder',
  restoreBackup: 'Restore a backup',
  removeFromList: 'Remove from list',
  removeTitle: (title: string) => `Remove “${title}” from the list?`,
  removeMessage: 'The book’s file stays where it is. You can open it again with Open book.',
  renameTitle: 'Rename book',
  bookTitle: 'Title',
  bookNotOpened: 'The book didn’t open',
  bookNotChanged: (problem: Exclude<ChangedBook, 'done'>) =>
    problem === 'incomplete' ? 'The copy is not complete' : 'Nothing was changed',
  whyNotOpened: (problem: NotOpened) => {
    if (problem.reason === 'newer') {
      return `This book was made with a newer version of the app (${problem.version}).`
    }
    return problem.reason === 'alreadyOpen' ? '' : notOpened[problem.reason]
  },
  whyNotChanged: (problem: Exclude<ChangedBook, 'done'>) => notChanged[problem],
  backupsTitle: (title: string) => `Backups of “${title}”`,
  backupsMessage: 'A backup opens as a new book beside this one.',
  noBackups: 'There are no backups of this book yet.',
  backupTime: (time: number) => `${dateOf(time)}, ${timeOf(time)}`,
  firstPage: 'Page 1',
  loading: 'Loading',
  restore: 'Open this backup',
  whyNotRestored: ({ reason }: NotOpened) =>
    notRestored[reason] ??
    'This backup can’t be opened. Check that you may write to the book’s folder.',

  savedStatus: { saved: 'Saved', saving: 'Saving', failed: 'Not saved' },
  notSaved: (reason: SaveFailure) => notSaved[reason],
  crashed: (time: string) =>
    `The app closed unexpectedly. Your book is back to where it was at ${timeOf(time)}.`,
  recovered: (time: number) =>
    `This book’s file is damaged. We opened the backup from ${timeOf(time)} and kept the damaged file.`,
  seeMissing: 'See what’s missing',
  missingTitle: 'What couldn’t be recovered',
  missingPhotos: 'These photos are not in the backup. Add them again from your own copies.',
  nothingMissing: 'Every photo was recovered.',
  viewing: {
    inUse: 'This book is open somewhere else, so you can look but not change it.',
    cannotWrite:
      'This book is in a place that can’t be written to, so you can look but not change it.',
  },
  saveCopy: 'Save a copy',
  lowSpace: 'This drive has less than 500 MB free. Make some room soon.',
  lostInCopy: (amount: number) => `${count(amount, 'photo')} couldn’t be copied.`,

  preview: 'Preview (F5)',
  previewWord: 'Preview',
  export: 'Export',
  exportKey: 'Export (Ctrl+E)',
  sendToPrinter: 'Send to a printer',
  printAtHome: 'Print at home',
  completeCopy: 'Save a complete copy',
  importTextNow: 'Import text…',
  importText: 'Import text',
  addText: 'Add to book',
  addingText: 'Adding…',
  textFound: (name: string, found: Record<'paragraphs' | 'chapters' | 'pictures', number>) =>
    `${name} has ${list.format([
      count(found.paragraphs, 'paragraph'),
      ...(found.chapters ? [count(found.chapters, 'chapter')] : []),
      ...(found.pictures ? [count(found.pictures, 'picture')] : []),
    ])}.`,
  textPlace: 'The text starts on the next blank page, and pages are added until it fits.',
  staysBehind: 'These stay in the file and won’t be in the book:',
  leftOut: {
    tables: (amount) => count(amount, 'table'),
    notes: (amount) => count(amount, 'footnote or endnote', 'footnotes and endnotes'),
    comments: (amount) => count(amount, 'comment'),
    headers: () => 'Page headers and footers',
    pictures: (amount) =>
      count(amount, 'picture that can’t be read', 'pictures that can’t be read'),
    drawings: (amount) => count(amount, 'chart or drawing', 'charts and drawings'),
    textBoxes: (amount) => count(amount, 'text box', 'text boxes'),
    equations: (amount) => count(amount, 'equation'),
    links: (amount) =>
      `${count(amount, 'web address', 'web addresses')} behind linked words. The words are kept.`,
    contents: () => 'The contents page. Add your own from the chapters.',
    deleted: (amount) => count(amount, 'tracked deletion'),
    symbols: (amount) => count(amount, 'symbol from a symbol font', 'symbols from a symbol font'),
  } satisfies Record<LeftOut, (amount: number) => string>,
  textProblems: {
    old: 'This is an old Word file or it has a password. Save it as .docx without a password, then try again.',
    unknown: 'This isn’t a Word, RTF or text file.',
    tooLarge: 'This file is too large to import. Split it into smaller files.',
    unreadable: 'This file is damaged or has no text.',
    failed: 'The text couldn’t be added. The book is unchanged.',
  },
  checkPdf: 'Check a PDF',
  compactBook: 'Compact this book',
  compact: 'Compact',
  compactTitle: 'Compact this book?',
  compactMessage:
    'Full-size copies of photos that are no longer on a page are taken out of the book file. The photos on your PC are not touched. You can’t undo earlier changes after this.',
  compacting: 'Compacting',
  notCompacted: 'The book couldn’t be compacted, and nothing was lost. Try again.',
  compacted: (freed: number, kept: number) =>
    [
      freed < 1024 ** 2 / 10
        ? 'The book file was already compact.'
        : `The book file is ${(freed / 1024 ** 2).toFixed(1)} MB smaller.`,
      ...(kept
        ? [`${count(kept, 'photo')} stayed, because no other copy was found on this PC.`]
        : []),
    ].join(' '),

  photos: 'Photos',
  addPhotos: 'Add photos',
  addFolder: 'Add folder',
  noPhotos: 'Your photos show here. You can drop a folder too.',
  dropFiles: 'Drop to add to the book',
  adding: 'Adding photos',
  addingPhoto: (name: string) => (name ? `Adding ${name}` : 'Getting ready to add photos'),
  unpacking: (name: string) => `Unpacking ${name}`,
  waitingFor: (name: string) => `Waiting for ${name} to download`,
  progress: (done: number, total: number) =>
    `${done.toLocaleString('en')} of ${total.toLocaleString('en')}`,
  imported,
  seeWhich: 'See which',
  notAdded: 'Files that weren’t added',
  skipReason: (reason: SkipReason) => skipReasons[reason],
  onPage: (page: number) => `Page ${page}`,
  cover: 'Cover',
  insideCover: 'Inside cover',

  allPhotos: 'All photos',
  albums: 'Albums',
  inAlbum: (name: string) => `Album: ${name}`,
  newAlbum: 'New album',
  albumName: 'Album name',
  createAlbum: 'Create album',
  renameAlbum: 'Rename album',
  moveUp: 'Move up',
  moveDown: 'Move down',
  deleteAlbum: 'Delete album',
  removeFromAlbum: 'Remove from album',
  addToAlbum: 'Add to album',
  search: 'Search photos',
  searchHint: 'Name, album or tag',
  sortBy: 'Sort by',
  sorts: { taken: 'Date taken', name: 'File name', added: 'Date added', rating: 'Rating' },
  order: 'Order',
  orders: { ascending: 'Smallest or oldest first', descending: 'Largest or newest first' },
  forChosen: 'For the selected photos',
  filter: 'Filter',
  filtersOn: (amount: number) => `Filter, ${amount} on`,
  clearFilters: 'Clear filters',
  noMatches: 'No photos match.',
  expand: 'Fill the window',
  shrink: 'Back to the strip',
  sort: 'Sort',
  morePhotos: 'Other ways to add',
  show: 'Show',
  quickFilters: { all: 'All', unused: 'Not used', best: 'Best' },
  placeWord: 'Place',
  largeView: 'Larger view (Space)',
  dropAnywhere: 'You can also drop photos anywhere in this window.',
  sortOffer: 'Your photos are here. Sort them into pages now?',
  sortNow: 'Sort into pages',
  notNow: 'Not now',
  used: 'Used in the book',
  uses: { any: 'Used or not', used: 'Used', unused: 'Not used' },
  shape: 'Shape',
  shapes: { any: 'Any shape', portrait: 'Portrait', landscape: 'Landscape' },
  source: 'Added from',
  sources: {
    any: 'Anywhere',
    file: 'This PC',
    google: 'Google Photos',
    phone: 'Phone',
    pdf: 'A PDF',
  },
  rating: 'Rating',
  ratings: {
    '0': 'Any rating',
    '1': '1 star or more',
    '2': '2 stars or more',
    '3': '3 stars or more',
    '4': '4 stars or more',
    '5': '5 stars',
  },
  from: 'Taken from',
  to: 'Taken until',
  onlyFavorites: 'Favorites only',
  onlySuggested: 'Only suggested photos',
  onlySmall: 'Too small to print',
  onlyBlurry: 'Blurry',
  onlyLookalikes: 'Possible duplicates',
  showHidden: 'Show hidden photos',
  selected: (amount: number) => `${amount.toLocaleString('en')} selected`,
  photoCount: (amount: number) => count(amount, 'photo'),
  favorite: 'Favorite',
  hidden: 'Hidden',
  hide: 'Hide or show',
  placeOnPage: 'Place on this page',
  removePhotos: 'Remove from book',
  remove: 'Remove',
  keep: 'Keep',
  removeUsedTitle: (amount: number) => `Remove ${count(amount, 'photo')} from the book?`,
  removeUsedMessage: (pages: string[]) =>
    `Used on: ${pages.join(', ')}. Those places become empty. The files on your PC are not touched.`,
  stars: (rating: number) => count(rating, 'star'),
  usedTimes: (amount: number) => `Used ${count(amount, 'time')}`,
  timesUsed: (amount: number) => `Used ${count(amount, 'time')}. Show the page`,
  cannotFind: 'Can’t find original',
  changedFile: 'Changed',
  tooSmall: 'Too small to print',
  rawPreview: 'From raw preview',
  guessedDate: 'Date is a guess',
  missingSources: (amount: number) =>
    `${count(amount, 'photo')} can’t be found at full size. Choose the folder they are in now.`,
  uncheckedSources: (amount: number) =>
    `${count(amount, 'photo')} on a strange network drive ${amount === 1 ? 'was' : 'were'} not checked.`,
  lookForPhotos: 'Look for photos',
  findPhotos: 'Find photos',
  foundPhotos: (found: number, wanted: number) =>
    found === wanted
      ? `${count(found, 'photo')} found.`
      : `${found.toLocaleString('en')} of ${count(wanted, 'photo')} found.`,
  changedTitle: 'This photo changed. Use the new version?',
  changedMessage: (name: string) => `${name} was edited outside the app.`,
  useNew: 'Use the new version',
  keepOld: 'Keep this one',
  notUpdated: 'The new version couldn’t be read, so nothing was changed.',
  decide: 'Decide',
  changedPhotos: (amount: number) =>
    amount === 1
      ? '1 photo was edited outside the app.'
      : `${amount.toLocaleString('en')} photos were edited outside the app.`,
  previousPhoto: 'Previous photo',
  nextPhoto: 'Next photo',
  dateTaken: 'Date taken',
  noDate: 'No date',
  pixels: 'Size',
  camera: 'Camera',
  notKnown: 'Not known',
  printSize: 'Largest good print',
  usedOn: 'Used on',
  notUsed: 'Not used',

  sections: {
    general: 'General',
    editing: 'Editing',
    photos: 'Photos',
    google: 'Google Photos',
    color: 'Color',
    ai: 'AI',
    storage: 'Storage',
    privacy: 'Privacy',
    about: 'About',
  },
  units: 'Units',
  unitNames: { in: 'Inches', cm: 'Centimeters' },
  theme: 'Theme',
  themes: { system: 'Match Windows', light: 'Light', dark: 'Dark' },
  interfaceSize: 'Interface size',
  percent: (share: number) => `${Math.round(share * 100)}%`,
  booksFolder: 'Books folder',
  booksFolderHelp: 'New books are saved here. Books you already have stay where they are.',
  change: 'Change',
  showGuides: 'Show trim and safe guides',
  snapToGuides: 'Snap to guides',
  snapToObjects: 'Snap to objects',
  snapToGrid: 'Snap to grid',
  nudge: 'Arrow-key step, in points',
  nudgeHelp: 'A point is 1/72 of an inch.',
  tidying: {
    curlyQuotes: 'Turn straight quotes into curly ones',
    tidyDashes: 'Turn two hyphens into a dash',
    tidyDots: 'Turn three dots into an ellipsis',
  },
  autoEnhance: 'Enhance photos when they are added',
  skipDuplicates: 'Skip exact duplicates',
  skipDuplicatesHelp: 'A photo that is already in the book is counted but not added again.',
  colorProfile: 'Print color profile',
  colorProfileHelp:
    'Used when making files for a printer. Change it only if your printer gave you a profile.',
  builtIn: 'Built-in',
  backToBuiltIn: 'Use built-in',
  wrongProfile: 'This file is not a CMYK color profile, so the old one is still used.',
  cacheLimit: 'Temporary files limit',
  cacheLimitHelp: 'Applies the next time the app opens. Your books are not included.',
  gigabytes: (amount: number) => `${amount} GB`,
  cacheSize: (bytes: number) => `${(bytes / 1024 ** 2).toFixed(1)} MB in use now.`,
  clearCache: 'Clear temporary files',
  offline: 'Work offline',
  offlineHelp: 'Blocks every request to the internet. Books, photos and exports work the same.',
  privacy: 'The app sends no usage data or crash reports. Logs stay on this PC.',
  built: (date: string) => `Made on ${date}`,
  openLicenses: 'Licenses',
  openLogs: 'Open log folder',
  copyDiagnostics: 'Copy diagnostic details',
  copied: 'Copied. The details hold no names, photos or keys.',
}
