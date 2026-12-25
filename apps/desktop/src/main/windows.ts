import { join } from 'node:path'
import { BrowserWindow, nativeTheme, screen } from 'electron'
import { type Id, isId, isOneOf, orNull } from '@photobook/core'
import { bookChannels, type BookStart, type HomePlace, type NotOpened } from '../shared/books.ts'
import { homeChannels } from '../shared/home.ts'
import type { Library } from './books/library.ts'
import { origin } from './files.ts'
import { readJson, writeJson } from './json-file.ts'
import { background, isPlacement, placeWindow, smallest } from './placement.ts'
import type { RecentBooks } from './recent.ts'
import { handle } from './requests.ts'

const isStart = orNull(isOneOf<BookStart>('draft'))
const isHomePlace = orNull(isOneOf<HomePlace>('new-book'))
const mostCoverBytes = 2_000_000

const isCover = (value: unknown): value is Uint8Array | null =>
  value === null ||
  (value instanceof Uint8Array &&
    value.length <= mostCoverBytes &&
    [0xff, 0xd8, 0xff].every((byte, index) => value[index] === byte))

export class Windows {
  private home: BrowserWindow | undefined
  private help: BrowserWindow | undefined
  private readonly books = new Map<Id, BrowserWindow>()
  private problem: NotOpened | null = null
  private readonly folder: string
  private readonly library: Library
  private readonly recent: RecentBooks
  private readonly zoom: () => number

  constructor(folder: string, library: Library, recent: RecentBooks, zoom: () => number) {
    this.folder = folder
    this.library = library
    this.recent = recent
    this.zoom = zoom
    library.onClosed = ({ path, book }) => {
      this.recent.update(path, book)
      this.homeChanged()
    }
    library.onMoved = ({ path, book }) => this.recent.put(path, book, Date.now())
    this.answerRequests()
  }

  private create(kind: 'home' | 'book' | 'help'): BrowserWindow {
    const file = join(this.folder, `${kind}-window.json`)
    const saved = readJson(file)
    const { maximized, ...bounds } = placeWindow(
      isPlacement(saved) ? saved : undefined,
      screen.getPrimaryDisplay().workArea,
      screen.getAllDisplays().map(({ workArea }) => workArea),
    )
    const window = new BrowserWindow({
      ...bounds,
      minWidth: smallest.width,
      minHeight: smallest.height,
      backgroundColor: background[nativeTheme.shouldUseDarkColors ? 'dark' : 'light'],
      webPreferences: {
        preload: join(import.meta.dirname, '../preload/index.cjs'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        zoomFactor: this.zoom(),
      },
    })
    if (maximized) window.maximize()
    window.on('close', () => {
      writeJson(file, { ...window.getNormalBounds(), maximized: window.isMaximized() })
    })
    window.webContents.on('dom-ready', () => window.webContents.setZoomFactor(this.zoom()))
    this.library.watch(window)
    return window
  }

  private bringForward(window: BrowserWindow): void {
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
  }

  showHome(place: HomePlace | null = null): void {
    const address = `${origin}/index.html${place ? `#${place}` : ''}`
    if (this.home) {
      if (place) void this.home.loadURL(address)
      this.bringForward(this.home)
      return
    }
    const window = this.create('home')
    this.home = window
    window.on('closed', () => {
      this.home = undefined
    })
    void window.loadURL(address)
  }

  showHelp(page: string | null): void {
    const address = `${origin}/index.html#help/${encodeURIComponent(page ?? '')}`
    if (this.help) {
      if (page) void this.help.loadURL(address)
      this.bringForward(this.help)
      return
    }
    const window = this.create('help')
    this.help = window
    window.on('closed', () => {
      this.help = undefined
    })
    void window.loadURL(address)
  }

  homeChanged(): void {
    this.home?.webContents.send(homeChannels.changed)
  }

  takeProblem(): NotOpened | null {
    const { problem } = this
    this.problem = null
    return problem
  }

  show(id: Id, start: BookStart | null = null): void {
    const open = this.books.get(id)
    if (open) {
      this.bringForward(open)
      return
    }
    const session = this.library.session(id)
    if (!session) return
    const window = this.create('book')
    this.books.set(id, window)
    window.on('closed', () => this.books.delete(id))
    this.library.move(id, window.webContents)
    this.recent.put(session.path, session.book, Date.now())
    this.homeChanged()
    void window.loadURL(`${origin}/index.html${start ? `#${start}` : ''}`)
  }

  async openFile(path: string): Promise<void> {
    const reply = await this.library.open(path)
    if (reply.opened || reply.reason === 'alreadyOpen') {
      this.show(reply.sessionId)
      return
    }
    this.problem = reply
    this.showHome()
    this.homeChanged()
  }

  private answerRequests(): void {
    handle(bookChannels.show, [isId, isStart], (_sender, id, start) => this.show(id, start))
    handle(bookChannels.current, [], (sender) =>
      sender === this.home?.webContents ? null : this.library.shownIn(sender),
    )
    handle(bookChannels.showHome, [isHomePlace], (_sender, place) => this.showHome(place))
    handle(bookChannels.putCover, [isId, isCover], (sender, id, picture) => {
      this.recent.putCover(this.library.own(sender, id).path, picture)
      this.homeChanged()
    })
  }
}
