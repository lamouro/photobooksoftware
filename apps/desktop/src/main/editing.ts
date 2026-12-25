import { shell } from 'electron'
import { type Guard, isId, isListOf } from '@photobook/core'
import { editingChannels as channels } from '../shared/editing.ts'
import { copyPhotos } from './books/copy-photos.ts'
import type { Library } from './books/library.ts'
import type { InstalledFonts } from './installed-fonts.ts'
import { handle } from './requests.ts'

const calculatorHelp =
  'https://support.blurb.com/hc/en-us/articles/207792946-PDF-to-Book-specifications-and-checklist'
const isList: Guard<string[]> = isListOf(isId, 10_000)

export function answerEditing(library: Library, fonts: InstalledFonts): void {
  handle(channels.paste, [], (sender) => sender.paste())
  handle(channels.openCalculator, [], () => shell.openExternal(calculatorHelp))
  handle(channels.fonts, [], () => fonts.faces())
  handle(channels.copyPhotos, [isId, isId, isList], (sender, from, to, prints) => {
    const target = library.own(sender, to)
    if (target.viewing) return prints
    const source = library.session(from)
    const wanted = new Set(prints)
    target.allowPaths(
      Object.values(source?.book.photos ?? {}).filter(({ fingerprint }) => wanted.has(fingerprint)),
    )
    return copyPhotos(source?.photos, target.photos, prints)
  })
}
