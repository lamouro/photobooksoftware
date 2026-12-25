import { applyTheme, readThemeFile, themes, writeThemeFile } from '../../../packages/layouts/src/index.ts'
import { assert, framesOn, lay, layouts, run, sampleBook } from '../M12-audit-1/setup.ts'

const book = lay(sampleBook(), 1, 'four-grid', ['photo-0', 'photo-1', 'photo-2', 'photo-3'])
const theme = readThemeFile(writeThemeFile({ ...themes[0]!, gap: 1e9 }))
if (theme) {
  const next = run(book, applyTheme(book, theme, layouts))
  const { width, height } = next.spec.trim
  for (const frame of framesOn(next, 1)) assert.ok(frame.x < width && frame.y < height && frame.width > 5, `a photo is at ${frame.x}, ${frame.y}, ${frame.width} pt wide`)
}
