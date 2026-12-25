import { existsSync, rmdirSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { app, BrowserWindow, dialog, shell, type WebContents } from 'electron'
import {
  type Book,
  either,
  type Guard,
  type Id,
  isFlag,
  isId,
  isOneOf,
  isShape,
  isText,
  isCoverReady,
  isWhole,
  orderNotes,
  orNull,
} from '@photobook/core'
import {
  exportEbook,
  exportForIllustrator,
  exportHomeSheets,
  exportPictures,
  exportPrint,
  type ExportRequest,
  type ExportResult,
  exportShared,
  exportWall,
  type PageRange,
  printColors,
} from '@photobook/export'
import {
  type ExportChoices,
  exportChannels as channels,
  type ExportReply,
  type HomeChoices,
  type PrintReply,
} from '../shared/exports.ts'
import { readSource } from './books/copy.ts'
import type { Library } from './books/library.ts'
import { fileNameFor, freePath } from './books/paths.ts'
import type { BookSession } from './books/session.ts'
import { InstalledFonts, windowsFontFolders } from './installed-fonts.ts'
import { printSheets } from './printing.ts'
import { handle } from './requests.ts'

type OwnProfile = NonNullable<ExportRequest['profile']>
type Place = { folder: string | null; made: string[] }

const uploadPage = 'https://www.blurb.com/pdf-to-book'
const beside = (path: string) => join(import.meta.dirname, path)
const parts = {
  worker: beside('../export/worker.js'),
  assets: beside('../export/assets'),
  fonts: beside('../renderer/fonts'),
}

const range = orNull(isShape({ from: isWhole(1, 10_000), to: isWhole(1, 10_000) }))
const isChoices: Guard<ExportChoices> = either(
  either(
    isShape({ kind: isOneOf('print'), cover: isFlag }),
    isShape({ kind: isOneOf('illustrator'), range, embedPhotos: isFlag }),
  ),
  either(
    isShape({ kind: isOneOf('share'), range, spreads: isFlag, watermark: isText(200) }),
    either(
      isShape({
        kind: isOneOf('pictures'),
        range,
        spreads: isFlag,
        format: isOneOf('jpg', 'png'),
        density: isWhole(72, 300),
      }),
      either(
        isShape({ kind: isOneOf('ebook'), range }),
        either(
          isShape({ kind: isOneOf('wall'), format: isOneOf('pdf', 'tiff', 'jpg') }),
          isShape({ kind: isOneOf('copy') }),
        ),
      ),
    ),
  ),
)
const isHomeChoices: Guard<HomeChoices> = isShape({
  layout: isOneOf('fit', 'booklet', 'twoUp'),
  range,
})

const usualFolder = ({ path, book }: BookSession) =>
  join(dirname(path), `${fileNameFor(book.title)} exports`)

function checkRange({ pages }: Book, wanted: PageRange | null): void {
  if (wanted && (wanted.from > wanted.to || wanted.to > pages.length)) {
    throw new Error('These pages are not in the book')
  }
}

const withoutCover = (book: Book): Book => ({
  ...book,
  spec: { ...book.spec, profile: { ...book.spec.profile, exportedCover: null } },
})

async function saveCopy(
  session: BookSession,
  folder: string,
  watched: Pick<ExportRequest, 'signal' | 'onProgress'>,
): Promise<{ reply: ExportReply; paths: string[] }> {
  const isNew = !existsSync(folder)
  try {
    const path = freePath(folder, fileNameFor(session.book.title))
    const saved = await session.saveCompleteCopy(path, watched)
    if (saved.saved) {
      const { lostPhotos = [] } = saved
      const names = [basename(path)]
      const reply = { kind: 'done', names, folder, coverLeftOut: false, lostPhotos } as const
      return { reply, paths: [path] }
    }
    if (isNew) rmdirSync(folder)
    if (watched.signal?.aborted) return { reply: { kind: 'cancelled' }, paths: [] }
    const reason = saved.reason === 'full' ? 'full' : 'cannotWrite'
    return { reply: { kind: 'failed', reason, detail: saved.reason }, paths: [] }
  } catch (error) {
    const { message } = error as Error
    return { reply: { kind: 'failed', reason: 'cannotWrite', detail: message }, paths: [] }
  }
}

function runExport(request: ExportRequest, choices: Exclude<ExportChoices, { kind: 'copy' }>) {
  const { book } = request
  const printed = isCoverReady(book) ? book : withoutCover(book)
  switch (choices.kind) {
    case 'print': {
      const chosen = choices.cover ? printed : withoutCover(book)
      const notes = orderNotes(chosen, chosen.spec.profile.exportedCover !== null)
      return exportPrint({ ...request, book: chosen, notes })
    }
    case 'illustrator':
      return exportForIllustrator({ ...request, ...choices, book: printed })
    case 'share':
      return exportShared({ ...request, ...choices })
    case 'wall':
      return exportWall({ ...request, ...choices })
    case 'ebook':
      return exportEbook({ ...request, ...choices })
    default:
      return exportPictures({ ...request, ...choices })
  }
}

export function answerExports(
  library: Library,
  ownProfile: () => OwnProfile | null,
  fonts = new InstalledFonts(windowsFontFolders()),
): void {
  const running = new Map<Id, { stop: AbortController; ended: Promise<unknown> }>()
  const places = new WeakMap<BookSession, Place>()
  const placeOf = (session: BookSession): Place => {
    const place = places.get(session) ?? { folder: null, made: [] }
    places.set(session, place)
    return place
  }
  const profile = () => {
    const own = ownProfile()
    return own ? { profile: own } : {}
  }

  async function run<Reply>(
    sender: WebContents,
    id: Id,
    work: (session: BookSession, request: Omit<ExportRequest, 'folder'>) => Promise<Reply>,
  ): Promise<Reply> {
    const faces = await fonts.faces()
    const session = library.own(sender, id)
    if (running.has(id)) throw new Error('This book is already being exported')
    const stop = new AbortController()
    const abort = () => stop.abort()
    sender.once('destroyed', abort)
    const { book, photos } = session
    const byPrint = new Map(Object.values(book.photos).map((photo) => [photo.fingerprint, photo]))
    const ended = work(session, {
      book,
      parts,
      installedFonts: { faces, read: (file) => fonts.read(file) },
      signal: stop.signal,
      ...profile(),
      readPhoto: async (fingerprint, kind) => {
        const photo = byPrint.get(fingerprint)
        const stored = photos.read(fingerprint, kind)
        return (
          stored ??
          (kind === 'original' && photo ? readSource(photo, session.knowsPlace) : undefined)
        )
      },
      onProgress: (progress) => {
        if (!sender.isDestroyed()) sender.send(channels.progress, progress)
      },
    })
    running.set(id, { stop, ended })
    try {
      return await ended
    } finally {
      running.delete(id)
      if (!sender.isDestroyed()) sender.off('destroyed', abort)
    }
  }

  handle(channels.missingOriginals, [isId], async (sender, id) => {
    const missing: Id[] = []
    const session = library.own(sender, id)
    for (const photo of session.originalsMissing()) {
      if (!(await readSource(photo, session.knowsPlace))) missing.push(photo.id)
    }
    return missing
  })
  handle(channels.printColors, [], () => printColors(parts, profile().profile))
  handle(channels.folder, [isId], (sender, id) => {
    const session = library.own(sender, id)
    return placeOf(session).folder ?? usualFolder(session)
  })
  handle(channels.chooseFolder, [isId], async (sender, id) => {
    const session = library.own(sender, id)
    const place = placeOf(session)
    const window = BrowserWindow.fromWebContents(sender)
    const chosen =
      window &&
      (await dialog.showOpenDialog(window, {
        defaultPath: dirname(place.folder ?? usualFolder(session)),
        properties: ['openDirectory', 'createDirectory'],
      }))
    place.folder = chosen?.filePaths[0] ?? place.folder
    return place.folder ?? usualFolder(session)
  })
  handle(channels.start, [isId, isChoices], (sender, id, choices) =>
    run(sender, id, async (session, request): Promise<ExportReply> => {
      const place = placeOf(session)
      const folder = place.folder ?? usualFolder(session)
      if (choices.kind === 'copy') {
        const { reply, paths } = await saveCopy(session, folder, request)
        if (paths.length) place.made = paths
        return reply
      }
      if ('range' in choices) checkRange(session.book, choices.range)
      const result: ExportResult = await runExport({ ...request, folder }, choices)
      if (result.kind !== 'done') return result
      const { paths, coverLeftOut } = result
      place.made = paths
      const names = paths.map((path) => basename(path))
      return { kind: 'done', names, folder, coverLeftOut, lostPhotos: [] }
    }),
  )
  handle(channels.cancel, [isId], async (sender, id) => {
    library.own(sender, id)
    running.get(id)?.stop.abort()
  })
  handle(channels.showFiles, [isId], (sender, id) => {
    const [first] = placeOf(library.own(sender, id)).made
    if (first) shell.showItemInFolder(first)
  })
  handle(channels.openUploadPage, [], () => shell.openExternal(uploadPage))
  handle(channels.showFullScreen, [isFlag], (sender, isFull) =>
    BrowserWindow.fromWebContents(sender)?.setFullScreen(isFull),
  )
  handle(channels.printAtHome, [isId, isHomeChoices], (sender, id, choices) =>
    run(sender, id, (session, request): Promise<PrintReply> => {
      checkRange(session.book, choices.range)
      return printSheets(choices.layout, (folder) =>
        exportHomeSheets({ ...request, ...choices, folder }),
      )
    }),
  )

  app.on('before-quit', (event) => {
    if (!running.size) return
    event.preventDefault()
    const left = [...running.values()]
    for (const { stop } of left) stop.abort()
    void Promise.allSettled(left.map(({ ended }) => ended)).then(() => app.quit())
  })
}
