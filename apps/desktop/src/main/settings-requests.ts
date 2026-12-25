import { release } from 'node:os'
import { basename, join } from 'node:path'
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  nativeTheme,
  screen,
  session,
  shell,
  type WebContents,
} from 'electron'
import { type Guard, isPart, product } from '@photobook/core'
import {
  type About,
  type ChosenByPage,
  settingGuards,
  settingsChannels as channels,
  type SettingsView,
} from '../shared/settings.ts'
import { copyColorProfile } from './color-profile.ts'
import { readJson } from './json-file.ts'
import type { Log } from './log.ts'
import { handle } from './requests.ts'
import type { SettingsStore } from './settings.ts'

const { booksFolder: _folder, colorProfile: _profile, ...pageGuards } = settingGuards
const isChosenByPage: Guard<Partial<ChosenByPage>> = isPart(pageGuards)

function about(): About {
  const { built } = readJson(join(app.getAppPath(), 'package.json')) as { built: string }
  return { version: app.getVersion(), built }
}

function diagnostics({ offline, theme, interfaceSize }: SettingsView): string {
  const { version, built } = about()
  const screens = screen
    .getAllDisplays()
    .map(({ size, scaleFactor }) => `${size.width}x${size.height} at ${scaleFactor * 100}%`)
  return [
    `${product.name} ${version}, built ${built}`,
    `System: ${process.platform} ${release()} ${process.arch}`,
    `Electron ${process.versions.electron}, Chromium ${process.versions.chrome}`,
    `Memory: ${Math.round(process.getSystemMemoryInfo().total / 1024 ** 2)} GB`,
    `Screens: ${screens.join(', ')}`,
    `Settings: theme ${theme}, size ${interfaceSize * 100}%, ${offline ? 'offline' : 'online'}`,
  ].join('\n')
}

async function ask(
  sender: WebContents,
  options: Electron.OpenDialogOptions,
): Promise<string | undefined> {
  const window = BrowserWindow.fromWebContents(sender)
  return window ? (await dialog.showOpenDialog(window, options)).filePaths[0] : undefined
}

export function answerSettings(
  store: SettingsStore,
  log: Log,
  { booksFolder, profileFile }: { booksFolder: () => string; profileFile: string },
): void {
  const view = (): SettingsView => ({ ...store.current, booksFolder: booksFolder() })

  function apply(): void {
    nativeTheme.themeSource = store.current.theme
    for (const { webContents } of BrowserWindow.getAllWindows()) {
      webContents.setZoomFactor(store.current.interfaceSize)
      webContents.send(channels.changed, view())
    }
  }

  function change(values: Parameters<SettingsStore['change']>[0]): void {
    store.change(values)
    apply()
  }

  handle(channels.read, [], view)
  handle(channels.change, [isChosenByPage], (_sender, values) => change(values))
  handle(channels.chooseBooksFolder, [], async (sender) => {
    const folder = await ask(sender, {
      defaultPath: booksFolder(),
      properties: ['openDirectory', 'createDirectory'],
    })
    if (folder) change({ booksFolder: folder })
  })
  handle(channels.chooseColorProfile, [], async (sender) => {
    const path = await ask(sender, {
      properties: ['openFile'],
      filters: [{ name: 'Color profiles', extensions: ['icc', 'icm'] }],
    })
    if (!path) return true
    const isCopied = await copyColorProfile(path, profileFile)
    if (isCopied) change({ colorProfile: basename(path) })
    return isCopied
  })
  handle(channels.resetColorProfile, [], () => change({ colorProfile: null }))
  handle(channels.cacheSize, [], () => session.defaultSession.getCacheSize())
  handle(channels.clearCache, [], async () => {
    await session.defaultSession.clearCache()
    await session.defaultSession.clearCodeCaches({})
  })
  handle(channels.about, [], about)
  handle(channels.openLicenses, [], async () => {
    await shell.openPath(
      app.isPackaged
        ? join(process.resourcesPath, 'THIRD-PARTY-NOTICES.txt')
        : join(app.getAppPath(), '../../THIRD-PARTY-NOTICES.md'),
    )
  })
  handle(channels.openLogs, [], async () => {
    log.write('Log folder opened')
    await shell.openPath(log.folder)
  })
  handle(channels.copyDiagnostics, [], () => clipboard.writeText(diagnostics(view())))
  nativeTheme.themeSource = store.current.theme
}
