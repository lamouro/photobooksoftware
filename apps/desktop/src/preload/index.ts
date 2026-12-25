import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { type AiBridge, aiChannels } from '../shared/ai.ts'
import { bookChannels, type BooksBridge } from '../shared/books.ts'
import { type Bridge, channels } from '../shared/bridge.ts'
import { type HomeBridge, homeChannels } from '../shared/home.ts'
import { photoChannels, type PhotosBridge } from '../shared/photos.ts'
import { type SettingsBridge, settingsChannels } from '../shared/settings.ts'

function listen(channel: string, work: (value: never) => void): () => void {
  const listener = (_event: unknown, value: unknown) => work(value as never)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.off(channel, listener)
  }
}

const bridge: Bridge = {
  version: () => ipcRenderer.invoke(channels.version),
}

let saveAll = async () => true
ipcRenderer.on(bookChannels.closing, () => {
  void saveAll()
    .catch(() => false)
    .then((mayClose) => ipcRenderer.send(bookChannels.mayClose, mayClose))
})

const books: BooksBridge = {
  create: (choices) => ipcRenderer.invoke(bookChannels.create, choices),
  choose: () => ipcRenderer.invoke(bookChannels.choose),
  save: (id, change) => ipcRenderer.invoke(bookChannels.save, id, change),
  saveElsewhere: (id, change) => ipcRenderer.invoke(bookChannels.saveElsewhere, id, change),
  saveCompleteCopy: (id) => ipcRenderer.invoke(bookChannels.saveCompleteCopy, id),
  backups: (id) => ipcRenderer.invoke(bookChannels.backups, id),
  backup: (id, takenAt) => ipcRenderer.invoke(bookChannels.backup, id, takenAt),
  restore: (id, takenAt) => ipcRenderer.invoke(bookChannels.restore, id, takenAt),
  compact: (id) => ipcRenderer.invoke(bookChannels.compact, id),
  close: (id) => ipcRenderer.invoke(bookChannels.close, id),
  show: (id) => ipcRenderer.invoke(bookChannels.show, id),
  current: () => ipcRenderer.invoke(bookChannels.current),
  putCover: (id, picture) => ipcRenderer.invoke(bookChannels.putCover, id, picture),
  showHome: () => ipcRenderer.invoke(bookChannels.showHome),
  onClosing: (work) => {
    saveAll = work
  },
}

const home: HomeBridge = {
  state: () => ipcRenderer.invoke(homeChannels.state),
  open: (id) => ipcRenderer.invoke(homeChannels.open, id),
  rename: (id, title) => ipcRenderer.invoke(homeChannels.rename, id, title),
  duplicate: (id) => ipcRenderer.invoke(homeChannels.duplicate, id),
  showInFolder: (id) => ipcRenderer.invoke(homeChannels.showInFolder, id),
  remove: (id) => ipcRenderer.invoke(homeChannels.remove, id),
  find: (id) => ipcRenderer.invoke(homeChannels.find, id),
  onChange: (work) => listen(homeChannels.changed, work),
}

const photos: PhotosBridge = {
  choose: (id, kind) => ipcRenderer.invoke(photoChannels.choose, id, kind),
  addDropped: (id, files) =>
    ipcRenderer.invoke(
      photoChannels.add,
      id,
      files.map((file) => webUtils.getPathForFile(file)).filter(Boolean),
    ),
  cancel: (id) => ipcRenderer.invoke(photoChannels.cancel, id),
  check: (id) => ipcRenderer.invoke(photoChannels.check, id),
  find: (id) => ipcRenderer.invoke(photoChannels.find, id),
  update: (id, photoId) => ipcRenderer.invoke(photoChannels.update, id, photoId),
  onProgress: (work) => listen(photoChannels.progress, work),
  onAdded: (work) => listen(photoChannels.added, work),
}

const settings: SettingsBridge = {
  read: () => ipcRenderer.invoke(settingsChannels.read),
  change: (values) => ipcRenderer.invoke(settingsChannels.change, values),
  chooseBooksFolder: () => ipcRenderer.invoke(settingsChannels.chooseBooksFolder),
  chooseColorProfile: () => ipcRenderer.invoke(settingsChannels.chooseColorProfile),
  resetColorProfile: () => ipcRenderer.invoke(settingsChannels.resetColorProfile),
  cacheSize: () => ipcRenderer.invoke(settingsChannels.cacheSize),
  clearCache: () => ipcRenderer.invoke(settingsChannels.clearCache),
  about: () => ipcRenderer.invoke(settingsChannels.about),
  openLicenses: () => ipcRenderer.invoke(settingsChannels.openLicenses),
  openLogs: () => ipcRenderer.invoke(settingsChannels.openLogs),
  copyDiagnostics: () => ipcRenderer.invoke(settingsChannels.copyDiagnostics),
  onChange: (work) => listen(settingsChannels.changed, work),
}

const ai: AiBridge = {
  state: (id) => ipcRenderer.invoke(aiChannels.state, id),
  change: (values) => ipcRenderer.invoke(aiChannels.change, values),
  pasteKey: () => ipcRenderer.invoke(aiChannels.pasteKey),
  removeKey: () => ipcRenderer.invoke(aiChannels.removeKey),
  test: () => ipcRenderer.invoke(aiChannels.test),
  models: () => ipcRenderer.invoke(aiChannels.models),
  openPage: (page) => ipcRenderer.invoke(aiChannels.openPage, page),
  estimate: (id, request) => ipcRenderer.invoke(aiChannels.estimate, id, request),
  run: (id, request) => ipcRenderer.invoke(aiChannels.run, id, request),
  cancel: (id) => ipcRenderer.invoke(aiChannels.cancel, id),
  onProgress: (work) => listen(aiChannels.progress, work),
  onChange: (work) => listen(aiChannels.changed, work),
}

contextBridge.exposeInMainWorld('ai', ai)
contextBridge.exposeInMainWorld('photobook', bridge)
contextBridge.exposeInMainWorld('books', books)
contextBridge.exposeInMainWorld('home', home)
contextBridge.exposeInMainWorld('photos', photos)
contextBridge.exposeInMainWorld('settings', settings)
