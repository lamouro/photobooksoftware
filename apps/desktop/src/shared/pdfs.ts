import type { Id } from '@photobook/core'
import type { PdfPart, PdfReport } from '@photobook/export'
import type { ImportSummary } from './photos.ts'

export type CheckedPdf = { name: string; report: PdfReport }

export const pdfChannels = {
  check: 'pdfs:check',
  read: 'pdfs:read',
  addPage: 'pdfs:add-page',
} as const

export type PdfsBridge = {
  check: (sessionId: Id, part: PdfPart) => Promise<CheckedPdf | null>
  read: (sessionId: Id) => Promise<Uint8Array>
  addPage: (sessionId: Id, number: number, picture: Uint8Array) => Promise<ImportSummary>
}
