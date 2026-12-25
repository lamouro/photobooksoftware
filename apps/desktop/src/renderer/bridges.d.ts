import type { BooksBridge } from '../shared/books.ts'
import type { EditingBridge } from '../shared/editing.ts'

declare global {
  interface Window {
    books: BooksBridge
    editing: EditingBridge
  }
}
