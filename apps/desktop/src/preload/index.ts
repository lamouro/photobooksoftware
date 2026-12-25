import { contextBridge, ipcRenderer } from 'electron'
import { bookChannels, type BooksBridge } from '../shared/books.ts'
import { type Bridge, channels } from '../shared/bridge.ts'
import { exportChannels, type ExportProgress, type ExportsBridge } from '../shared/exports.ts'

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
  onClosing: (work) => {
    saveAll = work
  },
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
  onProgress: (listener) => {
    const listen = (_event: unknown, progress: ExportProgress) => listener(progress)
    ipcRenderer.on(exportChannels.progress, listen)
    return () => ipcRenderer.off(exportChannels.progress, listen)
  },
}

contextBridge.exposeInMainWorld('photobook', bridge)
contextBridge.exposeInMainWorld('books', books)
contextBridge.exposeInMainWorld('exporting', exporting)
