import { words as google } from '../google/words.ts'
import type { Step } from '../ui/Steps.tsx'

export type HelpPage = {
  id: string
  title: string
  about: string
  steps?: string[]
  pictured?: Step[]
  notes?: string[]
}

export const pages: HelpPage[] = [
  {
    id: 'start',
    title: 'Start a book',
    about: 'A book is one file on your PC. Everything you do is saved as you go.',
    steps: [
      'On Home, press *New book* and type a title.',
      'Choose a size, a cover and a paper. You can change them later with *Change size or paper*.',
      'Choose *Sort my photos into pages*, *Pick a theme* or *Blank pages*, then press *Create book*.',
    ],
    notes: [
      '*Open book* opens a book that is not in the list.',
      '*Try the sample book* on an empty Home opens a finished book to look around in. Change anything you like, because it is your own copy.',
    ],
  },
  {
    id: 'photos',
    title: 'Add photos',
    about:
      'Photos stay where they are on your PC. The book keeps its own copy of each one you use.',
    steps: [
      'In the *Photos* tab, press *Add photos*, or *Add folder* in the *Other ways to add* menu. You can also drop photos or a folder on the window.',
      'Click a photo to put it on the open page, or drag it where you want it. Hold Ctrl to select several, then press *Place on this page*.',
      '*Not used* and *Best* narrow the row with one click. *Filter* has *Search photos* and the rest. Mark the ones you like with *Favorite*.',
    ],
    notes: [
      'The number on a photo says how many times it is in the book. Press *Show more rows*, or drag the lower edge of the row down, to see more photos at once.',
      'JPG, PNG, HEIC, TIFF, WebP, AVIF and most camera files work. Videos are counted and skipped.',
      'If you move your photo folder, the app says which photos it can’t find and offers to look for them.',
    ],
  },
  {
    id: 'phone',
    title: 'Photos from a phone',
    about:
      'Photos go straight from the phone to this PC over your home Wi-Fi, not over the internet.',
    steps: [
      'Put the phone on the same Wi-Fi as this PC.',
      'In the *Photos* tab, choose *Add from a phone* in the *Other ways to add* menu, then press *Show the code*.',
      'Point the phone’s camera at the code, tap the link and choose photos.',
      'Keep the page open on the phone until they are copied, then close the window here.',
    ],
    notes: [
      'Windows may ask whether the app may use the network. Tick private networks only and allow it.',
      'Each code works for one phone. For another phone, press *New code*.',
    ],
  },
  {
    id: 'google',
    title: 'Google Photos',
    about: google.about,
    pictured: google.steps.map(({ title, help, picture }) => ({ title, help, picture })),
    notes: [
      'Do these steps in *Settings*, under *Google Photos*. Each step there has a button that opens the right page.',
      google.download,
    ],
  },
  {
    id: 'draft',
    title: 'Sort photos into pages',
    about: 'The app can sort all your photos into pages. You can change every page afterwards.',
    steps: [
      'Press *Auto-sort* in the top bar.',
      'Choose how many photos go on each page, or *Mix* with the numbers to use ticked.',
      'Use all photos, or let the app pick the best ones first. You see which are picked, and a click moves any photo.',
      'Press *Sort into pages*. If you don’t like it, ask for another version in the message at the bottom.',
    ],
    notes: [
      'One *Undo* takes it all back.',
      'To change one page, open the *Layouts* tab and press a number there.',
      'To sort only the later pages again, press *Auto-sort* and choose to sort again after this page.',
      'Lock pages you like before you sort again, with *Lock pages* in the *Change pages* menu.',
      'Picking on this PC sends nothing. Picking with Claude Haiku needs your own key and shows the cost first.',
    ],
  },
  {
    id: 'pages',
    title: 'Change the pages',
    about: 'The column on the left shows every page. Press one to open it.',
    steps: [
      'Click an arrangement in the *Layouts* tab, or drag it onto a page. One *Undo* takes it back.',
      'Drag pages up or down to move them. The *Change pages* menu above them adds, copies and deletes pages, and has *Move earlier* and *Move later*.',
      'Add a frame, words or a shape with the buttons above the page.',
    ],
    notes: [
      'Drag to move and pull a corner to resize. The arrow keys move what is selected.',
      'Turn on *Precise* in the *View* menu for rulers, exact sizes, layers and a grid. *Guides* are in the same menu.',
      '*History* in the *More* menu lists every change and can go back to any of them.',
    ],
  },
  {
    id: 'crop',
    title: 'Crop a photo',
    about: 'The photo itself is never changed, only how it looks in this book.',
    steps: [
      'Select a photo on the page and press *Crop*, or press Enter.',
      'Drag the photo inside its frame and use the wheel to zoom. With the keyboard, use the arrows, + and −.',
      'Press *Accept crop*, or Enter.',
    ],
    notes: [
      'The number of dots per inch shows how sharp it will print. 200 or more prints well.',
      '*Enhance photo* lifts a dull photo a little. You see it before and after.',
    ],
  },
  {
    id: 'words',
    title: 'Write on a page',
    about: 'Words live in boxes. A style keeps the same kind of words looking alike.',
    steps: [
      'Press T, or *Text* above the page, and type.',
      'Choose a style in the panel on the right. Press Esc when you are done.',
      'To change every caption at once, open the *Text styles* tab, press *Edit Caption* and change the style.',
    ],
    notes: [
      'Find words anywhere in the book with Ctrl+F.',
      'If the text is longer than its box, the page offers to shrink the text or grow the box.',
    ],
  },
  {
    id: 'long-text',
    title: 'Long text',
    about: 'A long text runs through as many boxes and pages as it needs.',
    steps: [
      'Choose *Import text…* in the *More* menu and pick a Word, RTF or text file. You can also drop the file on the window.',
      'Read what will stay behind, then press *Add to book*. The text starts on the next blank page.',
      'Change words anywhere. The pages after them follow.',
    ],
    notes: [
      'When a text is longer than its box, press *Continue on the next page* or *Add pages until the text fits*.',
      'To make one text run through two boxes, select both and press *Link boxes*. *Start separate text here* takes them apart.',
      'For a novel or a family history, choose one of the trade books when you start.',
    ],
  },
  {
    id: 'kinds',
    title: 'Other formats',
    about:
      'Magazines, notebooks and wall art are at the end of the sizes when you press *New book*.',
    steps: [
      'For a magazine, choose *Magazine, 8.5 × 11 in*. Its title, issue number and date go on the cover, and the covers are printed inside too.',
      'For a notebook or planner, choose one of the notebooks. In the book, open *Page settings* and choose lines, dots, a grid, weeks or days under *Every page is*. A planner can start on any day.',
      'For a canvas or a poster, choose *Wall art* and type a size. In the book, open *Page settings* and choose what the sides show under *Edge style*.',
    ],
    notes: ['A book keeps its kind, so choose it before you start.'],
  },
  {
    id: 'look',
    title: 'Look and cover',
    about: 'A theme sets the colors, fonts and frames of the whole book.',
    steps: [
      'Pick a theme in the *Themes* tab. Your photos and words stay.',
      'Change the paper color of one page or all of them in the *Backgrounds* tab.',
      'Press *Cover* above the pages, pick a cover layout, then type a title under *Page settings*.',
    ],
    notes: [
      'The width of the spine follows the number of pages. Books under 0.25 in thick have no room for words there.',
      'If you own an ISBN, type it under *Page settings* and press *Add barcode*. It goes on the back.',
    ],
  },
  {
    id: 'check',
    title: 'Check the book',
    about:
      'The check looks for things that go wrong in print, such as soft photos and cut-off words.',
    steps: [
      'Press *Check* in the top bar.',
      'Press *Show* beside a line to see the place.',
      'Fix it, or press *Keep it* when you want it that way.',
    ],
    notes: [
      '*Preview* shows the book as it will be cut, without guides.',
      'To check a PDF from another app against this book, choose *Check a PDF* in the *More* menu. You can also place its pages in the book as pictures.',
    ],
  },
  {
    id: 'measurements',
    title: 'Printer measurements',
    about:
      'Each printer needs its own exact sizes, and the spine depends on the number of pages. Copy the numbers from your printer’s size calculator.',
    pictured: [
      {
        title: 'Finish the pages first',
        help: 'The numbers hold for one page count and one paper. Enter them again if either changes.',
        picture: { title: 'Your book', lines: ['80 pages', 'Standard paper'] },
      },
      {
        title: 'Open the calculator of your printer',
        help: 'Open *Page settings*, press *Printer measurements*, then *Open the printer’s instructions*. Choose the same size, cover, paper and page count there.',
        picture: {
          title: 'Size calculator',
          lines: ['Size', 'Paper', 'Pages'],
          button: 'Calculate',
        },
      },
      {
        title: 'Copy the page size',
        help: 'It is a little larger than the book, because the edge gets cut off.',
        picture: { title: 'Pages', lines: ['Width', 'Height'] },
      },
      {
        title: 'Copy the cover and the spine',
        help: 'The cover is one sheet: back, spine and front. Then press *Save measurements*.',
        picture: {
          title: 'Cover',
          lines: ['Back | Spine | Front', 'Width', 'Height', 'Spine width'],
        },
      },
    ],
  },
  {
    id: 'print',
    title: 'Get it printed',
    about: 'The app makes the files. You upload them to a printer and order there.',
    steps: [
      'Press *Export* and choose *Print at a book printer*.',
      'Press *Export* again. Nothing is added to your folder until every file is finished.',
      'Press *What next* for a list of what to choose at the printer.',
    ],
    notes: [
      'You can come back to that list with *Send to a printer* in the *More* menu.',
      'Order one copy first. Paper shows colors differently from a screen.',
      'For a quick look on paper, use *Print at home* in the *More* menu.',
    ],
  },
  {
    id: 'share',
    title: 'Share it on a screen',
    about: 'The same book can also be an e-book, a small PDF or a set of pictures.',
    steps: [
      'Press *Export*.',
      'Choose *E-book* for an EPUB file whose pages look like the book, *Share or proof* for one smaller PDF, or *Pictures* for a JPG or PNG of each page.',
      'Press *Export* again, then *Show files*.',
    ],
    notes: ['Wall art has *Print as wall art* there instead of a book printer.'],
  },
  {
    id: 'illustrator',
    title: 'Go on in Illustrator',
    about: 'You get a folder with a PDF, the photos and a script that builds the pages.',
    steps: [
      'Press *Export*, choose *Open in Illustrator* and press *Export* again.',
      'Unpack nothing and move nothing. Keep the folder as it is.',
      'In Illustrator, open File, Scripts, Other Script and choose “Build in Illustrator.jsx” in that folder.',
    ],
    notes: [
      'The words stay editable. Changes you make in Illustrator don’t come back to the book.',
    ],
  },
  {
    id: 'writing',
    title: 'Get help with writing',
    about:
      'Claude can suggest captions, titles and an intro. It needs a key of your own, and Anthropic bills you for what you use. A model on your own PC can do it too.',
    pictured: [
      {
        title: 'Open the key page',
        help: 'In *Settings*, under *AI*, press *Get a key*. Your browser opens Anthropic’s page, where you sign in.',
        picture: { title: 'Anthropic', lines: ['Email'], button: 'Sign in' },
      },
      {
        title: 'Add a little credit',
        help: 'A few dollars go a long way. The Settings page here shows what 200 photos cost.',
        picture: { title: 'Billing', lines: ['Credit'], button: 'Add' },
      },
      {
        title: 'Make a key and copy it',
        help: 'Any name will do. The key is shown once, so copy it right away.',
        picture: { title: 'New key', lines: ['Name', 'sk-ant-••••••'], button: 'Copy' },
      },
      {
        title: 'Paste it here',
        help: 'Press *Paste key*. Windows encrypts it for your account.',
        picture: { title: 'AI', lines: ['••••••••1a2b'], button: 'Test' },
      },
    ],
    notes: [
      'Then open the *Writing help* tab in a book. It tells you what is sent and what it costs before anything leaves your PC.',
      'To use no key and send nothing, install the free app Ollama. Then choose “A model on this PC, with Ollama” under *Suggestions come from*, and pick a model.',
    ],
  },
  {
    id: 'safe',
    title: 'Keep your book safe',
    about: 'The app keeps backups by itself, but they are on the same PC.',
    steps: [
      'To go back in time, choose *Restore a backup* in the *More* menu. The backup opens as a new book.',
      'To move a book to another PC or drive, choose *Save a complete copy* in the *More* menu. It holds every photo at full size.',
      'If the book file has grown large, choose *Compact this book*.',
    ],
    notes: ['Keep one complete copy on another drive before you order.'],
  },
]
