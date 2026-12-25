import { contextBridge, ipcRenderer } from 'electron'
import { bookChannels, type BooksBridge } from '../shared/books.ts'
import { type Bridge, channels } from '../shared/bridge.ts'
import { type EditingBridge, editingChannels } from '../shared/editing.ts'

const editing: EditingBridge = {
  paste: () => ipcRenderer.invoke(editingChannels.paste),
  copyPhotos: (from, to, fingerprints) =>
    ipcRenderer.invoke(editingChannels.copyPhotos, from, to, fingerprints),
  openCalculator: () => ipcRenderer.invoke(editingChannels.openCalculator),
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
  onClosing: (work) => {
    saveAll = work
  },
}

contextBridge.exposeInMainWorld('photobook', bridge)
contextBridge.exposeInMainWorld('books', books)
contextBridge.exposeInMainWorld('editing', editing)
