import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { BrowserWindow, dialog } from 'electron'
import { type Guard, isId, isListOf, isText } from '@photobook/core'
import { textChannels as channels } from '../shared/texts.ts'
import type { Library } from './books/library.ts'
import type { PhotoAdder } from './photos/requests.ts'
import { handle } from './requests.ts'
import { readChosen } from './text-files.ts'

const largestPicture = 128 * 1024 ** 2
const mostPictures = 10_000
const isPicture: Guard<Uint8Array> = (value): value is Uint8Array =>
  value instanceof Uint8Array && value.length <= largestPicture

export function answerTexts(library: Library, photos: PhotoAdder, unpackIn: string): void {
  handle(channels.choose, [isId], async (sender, id) => {
    library.own(sender, id)
    const window = BrowserWindow.fromWebContents(sender)
    if (!window) return null
    const { filePaths } = await dialog.showOpenDialog(window, {
      properties: ['openFile'],
      filters: [{ name: 'Word, RTF and text files', extensions: ['docx', 'rtf', 'txt'] }],
    })
    return filePaths[0] ? readChosen(filePaths[0]) : null
  })
  handle(channels.read, [isId, isText(40_000)], (sender, id, path) => {
    library.own(sender, id)
    return readChosen(path)
  })
  handle(
    channels.addPictures,
    [isId, isListOf(isPicture, mostPictures)],
    async (sender, id, pictures) => {
      library.own(sender, id)
      await mkdir(unpackIn, { recursive: true })
      const folder = await mkdtemp(join(unpackIn, 'text-'))
      try {
        const paths = pictures.map((_, index) => join(folder, `Picture ${index + 1}`))
        for (const [index, path] of paths.entries()) await writeFile(path, pictures[index]!)
        return await photos.add(sender, id, paths, { sourceKind: 'google' })
      } finally {
        await rm(folder, { recursive: true, force: true, maxRetries: 5 })
      }
    },
  )
}
