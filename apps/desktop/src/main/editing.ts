import { ipcMain, type IpcMainInvokeEvent, shell } from 'electron'
import { isId } from '@photobook/core'
import { editingChannels as channels } from '../shared/editing.ts'
import { copyPhotos } from './books/copy-photos.ts'
import type { Library } from './books/library.ts'
import { isLocal } from './files.ts'

const calculatorHelp =
  'https://support.blurb.com/hc/en-us/articles/207792946-PDF-to-Book-specifications-and-checklist'

const isList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= 10_000 && value.every(isId)

const known = ({ senderFrame }: IpcMainInvokeEvent) => {
  if (!isLocal(senderFrame?.url ?? '')) throw new Error('Unknown sender')
}

export function answerEditing(library: Library): void {
  ipcMain.handle(channels.paste, (event) => {
    known(event)
    event.sender.paste()
  })
  ipcMain.handle(channels.openCalculator, (event) => {
    known(event)
    return shell.openExternal(calculatorHelp)
  })
  ipcMain.handle(channels.copyPhotos, (event, from: unknown, to: unknown, prints: unknown) => {
    known(event)
    if (!isId(from) || !isId(to) || !isList(prints)) throw new Error('Wrong values')
    const target = library.session(to)
    if (!target || target.viewing) return prints
    return copyPhotos(library.session(from)?.photos, target.photos, prints)
  })
}
