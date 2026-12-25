import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, Menu, net, protocol } from 'electron'
import { product } from '@photobook/core'
import { channels } from '../shared/bridge.ts'
import { answerAi } from './ai/requests.ts'
import { Library } from './books/library.ts'
import { answerEditing } from './editing.ts'
import { answerExports } from './exports.ts'
import { fileFor } from './files.ts'
import { answerGoogle } from './google/requests.ts'
import { answerHome } from './home.ts'
import { InstalledFonts, windowsFontFolders } from './installed-fonts.ts'
import { Log } from './log.ts'
import { guardNetwork } from './network.ts'
import { answerPdfs } from './pdfs.ts'
import { answerPhone } from './phone/requests.ts'
import { answerPhotos } from './photos/requests.ts'
import { Places } from './places.ts'
import { RecentBooks } from './recent.ts'
import { handle, onFailedRequest } from './requests.ts'
import { answerSettings } from './settings-requests.ts'
import { SettingsStore } from './settings.ts'
import { answerTexts } from './texts.ts'
import { Windows } from './windows.ts'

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
const gigabyte = 1024 ** 3

const data = app.getPath('userData')
const settings = new SettingsStore(join(data, 'settings.json'))
const log = new Log(join(data, 'Logs'))
const recent = new RecentBooks(data)
const places = new Places(join(data, 'network-places.json'))
const installedFonts = new InstalledFonts(windowsFontFolders())

const bookIn = (args: string[], folder: string) => {
  const path = args.find(
    (arg) => !arg.startsWith('-') && arg.toLowerCase().endsWith(product.bookExtension),
  )
  return path && resolve(folder, path)
}

function answer(url: string, library: Library): Promise<Response | undefined> | undefined {
  const photo = library.photo(url)
  if (photo) return Promise.resolve(photo)
  const { pathname } = new URL(url)
  const [, cover] = /^\/covers\/(\w+)$/.exec(pathname) ?? []
  const [, font] = /^\/fonts\/(installed\/\d+)$/.exec(pathname) ?? []
  const file = cover
    ? recent.coverFile(cover)
    : font
      ? installedFonts.path(font)
      : fileFor(renderer, url)
  return file ? net.fetch(pathToFileURL(file).href).catch(() => undefined) : undefined
}

async function serve(url: string, library: Library): Promise<Response> {
  const found = await answer(url, library)
  if (!found) return new Response(null, { status: 404 })
  const headers = new Headers(found.headers)
  headers.set('Content-Security-Policy', policy)
  headers.set('Connection-Allowlist', '("*://*:*/*");webrtc=block')
  headers.set('X-Content-Type-Options', 'nosniff')
  return new Response(found.body, { status: found.status, headers })
}

function start(): void {
  log.write(`Started ${app.getVersion()}`)
  guardNetwork(() => settings.current.offline)
  const booksFolder = () =>
    settings.current.booksFolder ?? join(app.getPath('documents'), 'Photo Books')
  void installedFonts.faces()
  const library = new Library(() => ({
    booksFolder: booksFolder(),
    backupsFolder: join(data, 'Backups'),
    version: app.getVersion(),
    knowsPlace: (path) => places.knows(path),
  }))
  app.on('will-quit', () => library.closeAll())
  const windows = new Windows(data, library, recent, () => settings.current.interfaceSize)
  protocol.handle('app', (request) => serve(request.url, library))
  handle(channels.version, [], () => app.getVersion())
  answerHome(library, recent, windows, booksFolder)
  const unpackIn = join(data, 'Unpacked')
  const photos = answerPhotos(library, settings, places, unpackIn)
  answerPdfs(library, photos, unpackIn)
  answerEditing(library, installedFonts)
  answerTexts(library, photos, unpackIn)
  const profileFile = join(data, 'print-profile.icc')
  answerSettings(settings, log, { booksFolder, profileFile })
  const ownProfile = () => {
    const name = settings.current.colorProfile
    return name === null ? null : { bytes: readFileSync(profileFile), name }
  }
  answerExports(library, ownProfile, installedFonts)
  answerAi(library, log, {
    folder: join(data, 'AI'),
    isOffline: () => settings.current.offline,
  })
  answerGoogle(library, photos, log, {
    folder: join(data, 'Google'),
    unpackIn,
    isOffline: () => settings.current.offline,
  })
  answerPhone(library, photos, log, unpackIn)

  const open = (path: string | undefined) => {
    if (path) void windows.openFile(path)
    else windows.showHome()
  }
  app.on('second-instance', (_event, args, folder) => open(bookIn(args.slice(1), folder)))
  open(bookIn(process.argv.slice(1), process.cwd()))
}

Menu.setApplicationMenu(null)
app.setAppUserModelId(product.appId)
app.commandLine.appendSwitch('disk-cache-size', String(settings.current.cacheLimit * gigabyte))
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
])

process.on('uncaughtExceptionMonitor', (error) => log.write('Unexpected error', error))
process.on('unhandledRejection', (error) => log.write('Unexpected error', error))
onFailedRequest((channel, error) => log.write(`Request failed: ${channel}`, error))

app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-frame-navigate', (event) => event.preventDefault())
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.on('render-process-gone', (_gone, { reason }) => log.write(`Window stopped: ${reason}`))
})

app.on('window-all-closed', () => app.quit())

if (app.requestSingleInstanceLock()) void app.whenReady().then(start)
else app.quit()
