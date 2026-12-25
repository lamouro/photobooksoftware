import type { Problem, RunEnding, SkipReason, Task, Waiting, Wording } from '@photobook/ai'
import type { AiEstimate, AiService, PastedKey } from '../../shared/ai.ts'
import type { Tool } from './tasks.ts'
import { text } from '../text.ts'

const dollars = new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' })
const money = (amount: number): string =>
  amount > 0 && amount < 0.01 ? 'less than $0.01' : dollars.format(amount)
const { photoCount } = text
const count = (amount: number, one: string): string =>
  `${amount.toLocaleString('en')} ${amount === 1 ? one : `${one}s`}`
const about = (cost: number): string => (cost < 0.01 ? money(cost) : `about ${money(cost)}`)

const problems: Record<Problem, string> = {
  noKey: 'Add a key first.',
  wrongKey: 'This key was not accepted. Copy it again, or make a new one.',
  notAllowed: 'This key is not allowed to use the chosen model.',
  noCredit: 'There is no credit left with Anthropic for this key.',
  tooMany:
    'Anthropic is refusing more requests for now. Try again later, or check the limits of your account.',
  busy: 'Anthropic is busy. Try again later. Everything else keeps working.',
  noConnection: 'Anthropic could not be reached. Try again later. Everything else keeps working.',
  offline: 'Work offline is on in Settings, under Privacy.',
  noModel: 'This key can’t use the chosen model, or the model was retired. Choose another one.',
  refused:
    'Anthropic refused the request. Claude Opus 5.6 only works when the account allows keeping data for 30 days, which some business accounts don’t. Allow it, or choose Claude Haiku 5.5.',
}
const endings: Record<Exclude<RunEnding, Problem>, string> = {
  finished: 'Done.',
  cancelled: 'Stopped. What already came is kept.',
  limit: 'Stopped at the spending limit for this book. What already came is kept.',
}

const skips: Record<SkipReason, string> = {
  declined: 'Claude declined to answer',
  unclear: 'The answer could not be used',
  unreadable: 'The photo could not be read',
}

const waits: Record<Waiting['reason'], string> = {
  tooMany: 'Anthropic asked to wait',
  busy: 'Anthropic is busy',
  noConnection: 'No connection',
}

const smallPhotos = (photos: number): string =>
  `${photoCount(photos)}, made smaller (1024 pixels at most), without location, camera details or file name`

export function sentParts(task: Task, { photos }: AiEstimate): string[] {
  if (task.kind === 'tidy') return ['The selected text, and nothing else']
  if (task.kind === 'fit') return ['The selected text, and how many characters fit']
  if (task.kind === 'choose' || task.kind === 'pick') return [smallPhotos(photos)]
  const { notes, style, examples, language } = task.wording
  return [
    ...(photos ? [smallPhotos(photos)] : []),
    ...(task.kind === 'chapters' ? ['The first and last date of each chapter'] : []),
    ...(task.kind === 'titles' || task.kind === 'intro'
      ? ['The names and dates of your chapters']
      : []),
    ...(notes.trim() ? ['The names and notes you typed'] : []),
    ...(style === 'match' ? [count(examples.length, 'caption') + ' from this book'] : []),
    `The style you chose and the language (${language})`,
  ]
}

const localProblems: Partial<Record<Problem, string>> = {
  busy: 'Ollama is busy or could not run the model. Try again later, or choose a smaller model.',
  noConnection: 'Ollama is not answering. Start Ollama on this PC, then try again.',
  noModel: 'Choose a model that runs on this PC and can look at photos.',
  refused: 'Ollama refused the request. Update Ollama, or choose another model.',
}

export function summary(task: Task, { photos, saved, cost }: AiEstimate, isLocal: boolean): string {
  if (saved && !photos) return `${photoCount(saved)} already done. Nothing is sent.`
  const kept = saved ? ` ${photoCount(saved)} already done.` : ''
  const what =
    'paragraphs' in task
      ? 'Only the selected text'
      : photos
        ? photoCount(photos)
        : 'Chapter names, dates and notes'
  const where = isLocal ? 'free, stays on this PC' : `${about(cost)}, sent to Anthropic`
  return `${what}, ${where}.${kept}`
}

export const words = {
  title: 'Writing help',
  settingsTitle: 'AI settings',
  openSetUp: 'AI settings',
  changeKey: 'Replace key',
  tools: {
    captions: 'Suggest captions',
    chapters: 'Name chapters',
    titles: 'Title and subtitle',
    intro: 'Write a short intro',
    tidy: 'Tidy my text',
    fit: 'Shorten or lengthen to fit',
    choose: 'Help me choose photos',
  } satisfies Record<Tool, string>,
  tool: 'What to do',
  addKey: 'Add a key',
  addKeyWhy: 'for written suggestions',
  service: 'Suggestions come from',
  services: {
    claude: 'Claude, with your own key',
    ollama: 'A model on this PC, with Ollama',
  } satisfies Record<AiService, string>,
  problem: (problem: Problem) => problems[problem],
  ending: (ending: RunEnding) => ({ ...problems, ...endings })[ending],
  skipped: (reason: SkipReason) => skips[reason],
  skippedCount: (amount: number) => `${amount.toLocaleString('en')} left out`,
  waiting: (reason: Waiting['reason'], seconds: number) =>
    `${waits[reason]}. Trying again in ${count(seconds, 'second')}.`,
  noInternet: 'There is no internet connection.',

  keyNote:
    'The key is yours, and Anthropic bills you for what it is used for. This app takes nothing and sends nothing until you press a button.',
  keyRetention:
    'Claude Opus 5.6 needs an account that lets Anthropic keep what is sent for 30 days. Some business accounts don’t allow that. Claude Haiku 5.5 works without it.',
  key: 'Key',
  noKey: 'No key yet',
  keyShown: (end: string) => `••••••••${end}`,
  keyHelp:
    'Copy your key, then press Paste key. It is encrypted by Windows for your account and never shown again.',
  getKey: 'Get a key',
  pasteKey: 'Paste key',
  replaceKey: 'Paste another key',
  testKey: 'Test',
  testing: 'Testing',
  works: 'Works.',
  removeKey: 'Remove key',
  billing: 'Open billing page',
  pasted: {
    stored: 'Key added. Press Test to check it.',
    notAKey: 'What you copied is not a key. An Anthropic key starts with sk-ant-.',
    notProtected: 'Windows could not encrypt the key, so it was not kept.',
  } satisfies Record<PastedKey, string>,
  model: 'Model for writing',
  pickModel: 'Model for picking the best photos',
  modelPrice: (name: string, input: number, output: number) =>
    `${name}: ${dollars.format(input)} in, ${dollars.format(output)} out`,
  priceNote: (date: string) =>
    `Prices are for a million tokens and were read in ${date}. 200 photos cost about $1 with Opus and a few cents with Haiku.`,
  usable: (names: string[]) =>
    names.length ? `This key can use ${names.join(' and ')}.` : 'This key can use neither model.',
  hasLimit: 'Stop at a limit for each book',
  limit: 'Limit for each book, in dollars',
  limitHelp:
    'This is the app’s own estimate. Anthropic’s console has the real bill and a limit of its own.',
  spentMonth: (amount: number) => `Used this month: ${money(amount)}`,
  spentBook: (amount: number, limit: number | null) =>
    limit === null
      ? `Used for this book: ${money(amount)}`
      : `Used for this book: ${money(amount)} of ${money(limit)}`,

  consentTitle: 'Send this to Anthropic?',
  consentMessage: 'Anthropic makes Claude, the AI service your key belongs to. This will be sent:',
  consentKeeps:
    'Claude Opus 5.6 only works when Anthropic may keep what is sent for up to 30 days.',
  consentNothing:
    'Originals are never sent. Nothing in your book changes until you accept a suggestion.',
  consentCost: (cost: number) => `This costs ${about(cost)}, billed by Anthropic.`,
  send: 'Send',
  dearTitle: (cost: number) => `Spend ${about(cost)}?`,
  dearMessage: 'This run costs more than $1. Anthropic bills it to your key.',
  goOn: 'Spend it',
  passesLimit: (limit: number) =>
    `This may stop early, at the limit of ${money(limit)} for this book.`,

  suggest: 'Suggest',
  stop: 'Stop after this batch',
  working: 'Waiting for Claude',
  progress: (done: number, total: number) =>
    total > 1 ? `${done} of ${total} done` : 'Waiting for Claude',
  nothingCame: 'No usable suggestion came back.',

  for: 'For',
  thisPage: 'This page',
  wholeBook: 'The whole book',
  onlyMissing: 'Only photos without a caption',
  style: 'Style',
  styles: {
    plain: 'Plain',
    warm: 'Warm',
    playful: 'Playful',
    match: 'Match what I’ve written',
  } satisfies Record<Wording['style'], string>,
  length: 'Length',
  lengths: {
    few: 'A few words',
    one: 'One sentence',
    two: 'Two sentences',
  } satisfies Record<Wording['length'], string>,
  language: 'Language',
  notes: 'Names and notes',
  notesHelp: 'Claude never guesses who someone is. Type the names, places and dates it may use.',
  amount: 'How many to pick',
  mostPhotos: (most: number) =>
    `At most ${most} photos are looked at. The first ${most} by date are used.`,

  nothing: {
    captions: 'There are no photos here that need a caption.',
    chapters: 'This book has no chapters yet.',
    titles: 'Place some photos or add chapters first.',
    intro: 'Add chapters or type some notes first.',
    tidy: 'There is no text on this page.',
    fit: 'There is no text on this page.',
    choose: 'Add photos first.',
  } satisfies Record<Tool, string>,
  full: 'The text already fits and fills the box.',
  textBox: 'Text',
  startOver: 'Also suggest again for photos already done',
  tooLong: 'Select less text. At most 20,000 characters can be sent at once.',

  suggestions: 'Suggestions',
  photo: 'Photo',
  boxNumber: (number: number) => `Text ${number}`,
  chapterNumber: (number: number) => `Chapter ${number}`,
  check: 'Check this',
  checkHelp: 'It names something that is not in your notes.',
  skip: 'Skip',
  edit: 'Edit',
  accept: 'Accept',
  acceptAll: (amount: number) => `Accept all (${amount.toLocaleString('en')})`,
  addToPage: 'Add to this page',
  dismiss: 'Dismiss',
  noChanges: 'Nothing needs to change.',
  removed: 'Removed',
  added: 'Added',
  fits: 'This version fits the box.',
  notFits: 'Even the shortest version does not fit the box.',
  changesHelp: 'Press a change to leave it out.',
  textMoved: 'This text was edited since. Ask again.',
  showInLibrary: 'Show in library',
}

export const localWords: typeof words = {
  ...words,
  problem: (problem) => localProblems[problem] ?? words.problem(problem),
  ending: (ending) =>
    ending in localProblems ? localWords.problem(ending as Problem) : words.ending(ending),
  skipped: (reason) => (reason === 'declined' ? skips.unclear : skips[reason]),
  waiting: (_reason, seconds) =>
    `Ollama is not ready. Trying again in ${count(seconds, 'second')}.`,
  consentTitle: 'Let Ollama see this?',
  consentMessage: 'Ollama runs the model on this PC. The model will get:',
  consentCost: () => 'This costs nothing, and nothing leaves this PC.',
  consentKeeps: 'It can take several minutes, and the PC may be slow meanwhile.',
  send: 'Go on',
  working: 'Waiting for the model on this PC',
  progress: (done, total) =>
    total > 1 ? `${done} of ${total} done` : 'Waiting for the model on this PC',
  notesHelp:
    'The model is told never to guess who someone is. Type the names, places and dates it may use.',
}

export const ollamaWords = {
  about:
    'Ollama is a free app that runs AI models on your own PC. It needs no key and costs nothing, but it needs a capable computer. Your photos and text stay on this PC.',
  model: 'Model on this PC',
  choose: 'Choose a model',
  none: 'Ollama has no model that can look at photos. In Ollama, download one such as gemma4, then press Look again.',
  only: 'Only models that run on this PC and can look at photos are listed. Ollama’s cloud models are left out.',
  looking: 'Looking for models',
  look: 'Look again',
  get: 'Get Ollama',
}
