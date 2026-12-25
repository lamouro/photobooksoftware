import type { AiBridge } from '../shared/ai.ts'
import type { BooksBridge } from '../shared/books.ts'
import type { Bridge } from '../shared/bridge.ts'
import type { EditingBridge } from '../shared/editing.ts'
import type { ExportsBridge } from '../shared/exports.ts'
import type { GoogleBridge } from '../shared/google.ts'
import type { HomeBridge } from '../shared/home.ts'
import type { PdfsBridge } from '../shared/pdfs.ts'
import type { PhoneBridge } from '../shared/phone.ts'
import type { PhotosBridge } from '../shared/photos.ts'
import type { SettingsBridge } from '../shared/settings.ts'
import type { TextsBridge } from '../shared/texts.ts'

declare global {
  interface Window {
    ai: AiBridge
    photobook: Bridge
    books: BooksBridge
    editing: EditingBridge
    exporting: ExportsBridge
    google: GoogleBridge
    home: HomeBridge
    pdfs: PdfsBridge
    phone: PhoneBridge
    photos: PhotosBridge
    settings: SettingsBridge
    texts: TextsBridge
  }
}
