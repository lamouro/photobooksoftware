import { type BrowserWindow, ipcMain, type IpcMainEvent } from 'electron'
import { bookChannels as channels } from '../../shared/books.ts'

const patience = 10_000

function mayClose({ webContents }: BrowserWindow): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (answer: boolean) => {
      clearTimeout(timer)
      ipcMain.off(channels.mayClose, answered)
      resolve(answer)
    }
    const answered = ({ sender }: IpcMainEvent, answer: unknown) => {
      if (sender === webContents) finish(answer === true)
    }
    const timer = setTimeout(() => finish(true), patience)
    ipcMain.on(channels.mayClose, answered)
    webContents.send(channels.closing)
  })
}

export function saveBeforeClosing(
  window: BrowserWindow,
  hasBooks: () => boolean,
  finishWork: () => Promise<unknown>,
): void {
  let asking = false
  window.on('close', (event) => {
    if (!hasBooks() || window.webContents.isCrashed()) return
    event.preventDefault()
    if (asking) return
    asking = true
    void mayClose(window).then(async (answer) => {
      if (answer) await finishWork()
      asking = false
      if (answer && !window.isDestroyed()) window.destroy()
    })
  })
}
