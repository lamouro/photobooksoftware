import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { type AiBridge, aiChannels } from '../shared/ai.ts'
import { bookChannels, type BooksBridge } from '../shared/books.ts'
import { type Bridge, channels } from '../shared/bridge.ts'
import { type EditingBridge, editingChannels } from '../shared/editing.ts'
import { type GoogleBridge, googleChannels } from '../shared/google.ts'
import { type HomeBridge, homeChannels } from '../shared/home.ts'
import { pdfChannels, type PdfsBridge } from '../shared/pdfs.ts'
import { type PhoneBridge, phoneChannels } from '../shared/phone.ts'
import {
  type ImportSummary,
  nothingAdded,
  photoChannels,
  type PhotosBridge,
} from '../shared/photos.ts'
import { type SettingsBridge, settingsChannels } from '../shared/settings.ts'
import { textChannels, type TextsBridge } from '../shared/texts.ts'

function listen(channel: string, work: (value: never) => void): () => void {
  const listener = (_event: unknown, value: unknown) => work(value as never)
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.off(channel, listener)
  }
}

const editing: EditingBridge = {
  paste: () => ipcRenderer.invoke(editingChannels.paste),
  copyPhotos: (from, to, fingerprints) =>
    ipcRenderer.invoke(editingChannels.copyPhotos, from, to, fingerprints),
  openCalculator: () => ipcRenderer.invoke(editingChannels.openCalculator),
  fonts: () => ipcRenderer.invoke(editingChannels.fonts),
}
import { exportChannels, type ExportsBridge } from '../shared/exports.ts'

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
  findAgain: (id, change) => ipcRenderer.invoke(bookChannels.findAgain, id, change),
  saveCompleteCopy: (id) => ipcRenderer.invoke(bookChannels.saveCompleteCopy, id),
  backups: (id) => ipcRenderer.invoke(bookChannels.backups, id),
  backup: (id, takenAt) => ipcRenderer.invoke(bookChannels.backup, id, takenAt),
  restore: (id, takenAt) => ipcRenderer.invoke(bookChannels.restore, id, takenAt),
  compact: (id) => ipcRenderer.invoke(bookChannels.compact, id),
  close: (id) => ipcRenderer.invoke(bookChannels.close, id),
  copyWith: (id, change, name) => ipcRenderer.invoke(bookChannels.copyWith, id, change, name),
  show: (id, start = null) => ipcRenderer.invoke(bookChannels.show, id, start),
  current: () => ipcRenderer.invoke(bookChannels.current),
  putCover: (id, picture) => ipcRenderer.invoke(bookChannels.putCover, id, picture),
  showHome: (place = null) => ipcRenderer.invoke(bookChannels.showHome, place),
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
  sample: () => ipcRenderer.invoke(homeChannels.sample),
  showHelp: (page) => ipcRenderer.invoke(homeChannels.showHelp, page),
  onChange: (work) => listen(homeChannels.changed, work),
}

const photos: PhotosBridge = {
  choose: (id, kind) => ipcRenderer.invoke(photoChannels.choose, id, kind),
  addDropped: async (id, files) => {
    const paths = files.map((file) => webUtils.getPathForFile(file)).filter(Boolean)
    const skipped = files.flatMap((file) =>
      webUtils.getPathForFile(file) ? [] : [{ name: file.name, reason: 'no-file' as const }],
    )
    const summary: ImportSummary = paths.length
      ? await ipcRenderer.invoke(photoChannels.add, id, paths)
      : nothingAdded()
    return { ...summary, skipped: [...summary.skipped, ...skipped] }
  },
  cancel: (id) => ipcRenderer.invoke(photoChannels.cancel, id),
  check: (id) => ipcRenderer.invoke(photoChannels.check, id),
  find: (id) => ipcRenderer.invoke(photoChannels.find, id),
  update: (id, photoId) => ipcRenderer.invoke(photoChannels.update, id, photoId),
  analyse: (id) => ipcRenderer.invoke(photoChannels.analyse, id),
  hold: (id, isHeld) => ipcRenderer.invoke(photoChannels.hold, id, isHeld),
  onAnalysed: (work) => listen(photoChannels.analysed, work),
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

const exporting: ExportsBridge = {
  missingOriginals: (id) => ipcRenderer.invoke(exportChannels.missingOriginals, id),
  printColors: () => ipcRenderer.invoke(exportChannels.printColors),
  folder: (id) => ipcRenderer.invoke(exportChannels.folder, id),
  chooseFolder: (id) => ipcRenderer.invoke(exportChannels.chooseFolder, id),
  start: (id, choices) => ipcRenderer.invoke(exportChannels.start, id, choices),
  cancel: (id) => ipcRenderer.invoke(exportChannels.cancel, id),
  showFiles: (id) => ipcRenderer.invoke(exportChannels.showFiles, id),
  openUploadPage: () => ipcRenderer.invoke(exportChannels.openUploadPage),
  printAtHome: (id, choices) => ipcRenderer.invoke(exportChannels.printAtHome, id, choices),
  showFullScreen: (isFull) => ipcRenderer.invoke(exportChannels.showFullScreen, isFull),
  onProgress: (work) => listen(exportChannels.progress, work),
}

const pdfs: PdfsBridge = {
  check: (id, part) => ipcRenderer.invoke(pdfChannels.check, id, part),
  read: (id) => ipcRenderer.invoke(pdfChannels.read, id),
  addPage: (id, number, picture) => ipcRenderer.invoke(pdfChannels.addPage, id, number, picture),
}

const ai: AiBridge = {
  state: (id) => ipcRenderer.invoke(aiChannels.state, id),
  change: (values) => ipcRenderer.invoke(aiChannels.change, values),
  pasteKey: () => ipcRenderer.invoke(aiChannels.pasteKey),
  removeKey: () => ipcRenderer.invoke(aiChannels.removeKey),
  test: () => ipcRenderer.invoke(aiChannels.test),
  models: () => ipcRenderer.invoke(aiChannels.models),
  localModels: () => ipcRenderer.invoke(aiChannels.localModels),
  openPage: (page) => ipcRenderer.invoke(aiChannels.openPage, page),
  estimate: (id, request) => ipcRenderer.invoke(aiChannels.estimate, id, request),
  run: (id, request) => ipcRenderer.invoke(aiChannels.run, id, request),
  cancel: (id) => ipcRenderer.invoke(aiChannels.cancel, id),
  onProgress: (work) => listen(aiChannels.progress, work),
  onChange: (work) => listen(aiChannels.changed, work),
}

const google: GoogleBridge = {
  state: () => ipcRenderer.invoke(googleChannels.state),
  paste: () => ipcRenderer.invoke(googleChannels.paste),
  chooseKey: () => ipcRenderer.invoke(googleChannels.chooseKey),
  dropKey: (file) => ipcRenderer.invoke(googleChannels.dropKey, webUtils.getPathForFile(file)),
  removeKey: () => ipcRenderer.invoke(googleChannels.removeKey),
  test: () => ipcRenderer.invoke(googleChannels.test),
  signOut: () => ipcRenderer.invoke(googleChannels.signOut),
  openPage: (page) => ipcRenderer.invoke(googleChannels.openPage, page),
  add: (id) => ipcRenderer.invoke(googleChannels.add, id),
  openAgain: () => ipcRenderer.invoke(googleChannels.openAgain),
  cancel: () => ipcRenderer.invoke(googleChannels.cancel),
  onStage: (work) => listen(googleChannels.stage, work),
  onChange: (work) => listen(googleChannels.changed, work),
}

const texts: TextsBridge = {
  choose: (id) => ipcRenderer.invoke(textChannels.choose, id),
  read: (id, file) => ipcRenderer.invoke(textChannels.read, id, webUtils.getPathForFile(file)),
  addPictures: (id, pictures) => ipcRenderer.invoke(textChannels.addPictures, id, pictures),
}

const phone: PhoneBridge = {
  receive: (id) => ipcRenderer.invoke(phoneChannels.receive, id),
  renew: (address) => ipcRenderer.invoke(phoneChannels.renew, address),
  close: () => ipcRenderer.invoke(phoneChannels.close),
  onChange: (work) => listen(phoneChannels.changed, work),
}

contextBridge.exposeInMainWorld('ai', ai)
contextBridge.exposeInMainWorld('google', google)
contextBridge.exposeInMainWorld('photobook', bridge)
contextBridge.exposeInMainWorld('books', books)
contextBridge.exposeInMainWorld('home', home)
contextBridge.exposeInMainWorld('pdfs', pdfs)
contextBridge.exposeInMainWorld('phone', phone)
contextBridge.exposeInMainWorld('photos', photos)
contextBridge.exposeInMainWorld('settings', settings)
contextBridge.exposeInMainWorld('editing', editing)
contextBridge.exposeInMainWorld('exporting', exporting)
contextBridge.exposeInMainWorld('texts', texts)
