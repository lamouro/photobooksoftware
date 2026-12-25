import type { ExportsBridge } from '../../shared/exports.ts'

declare global {
  interface Window {
    exporting: ExportsBridge
  }
}
