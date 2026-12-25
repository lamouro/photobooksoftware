import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, ipcMain, Menu, net, protocol, session } from 'electron'
import { channels } from '../shared/bridge.ts'
import { Library } from './books/library.ts'
import { answerExports } from './exports.ts'
import { fileFor, isLocal, origin } from './files.ts'

const renderer = join(import.meta.dirname, '../renderer')
const policy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "font-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

Menu.setApplicationMenu(null)
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-frame-navigate', (event) => event.preventDefault())
  contents.on('will-attach-webview', (event) => event.preventDefault())
})

app.on('window-all-closed', () => app.quit())

async function serve(url: string, library: Library): Promise<Response> {
  const photo = library.photo(url)
  if (photo) return photo
  const file = fileFor(renderer, url)
  if (!file) return new Response(null, { status: 404 })
  const found = await net.fetch(pathToFileURL(file).href).catch(() => undefined)
  if (!found) return new Response(null, { status: 404 })
  const headers = new Headers(found.headers)
  headers.set('Content-Security-Policy', policy)
  headers.set('X-Content-Type-Options', 'nosniff')
  return new Response(found.body, { headers })
}

function closeOff(): void {
  const { defaultSession } = session
  defaultSession.setSpellCheckerLanguages([])
  defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false))
  defaultSession.setPermissionCheckHandler(() => false)
  defaultSession.webRequest.onBeforeRequest((request, answer) =>
    answer({ cancel: !isLocal(request.url) && !request.url.startsWith('file:') }),
  )
}

async function openHome(library: Library): Promise<void> {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  library.watch(window)
  window.once('ready-to-show', () => window.show())
  await window.loadURL(`${origin}/index.html`)
}

async function start(): Promise<void> {
  closeOff()
  const library = new Library(() => ({
    booksFolder: join(app.getPath('documents'), 'Photo Books'),
    backupsFolder: join(app.getPath('userData'), 'Backups'),
    version: app.getVersion(),
  }))
  answerExports(library)
  protocol.handle('app', (request) => serve(request.url, library))
  ipcMain.handle(channels.version, (event) => {
    if (!isLocal(event.senderFrame?.url ?? '')) throw new Error('Unknown sender')
    return app.getVersion()
  })
  await openHome(library)
}

void app.whenReady().then(start)
