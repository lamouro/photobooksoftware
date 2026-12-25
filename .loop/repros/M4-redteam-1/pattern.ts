import { pagesPdf } from '../../../packages/export/src/index.ts'
import { describePage } from '../../../packages/render/src/index.ts'
import { book, fonts } from '../M4-audit-1/setup.ts'
let failed = 0
for (const pattern of ['no such pattern', 'toString', '__proto__']) {
  const colors = [1, 2].map(() => ({ space: 'rgb' as const, r: 200, g: 200, b: 200 }))
  const page = { ...book.pages[0]!, objects: [], background: { kind: 'pattern' as const, pattern, colors } }
  try {
    await pagesPdf([describePage(book, page, fonts)], { fonts, picture: async () => new Uint8Array() })
    console.log(pattern, 'ok')
  } catch (error) {
    failed = 1
    console.log(pattern, String(error))
  }
}
process.exit(failed)
