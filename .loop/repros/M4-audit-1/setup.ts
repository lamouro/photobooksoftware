import { readFileSync } from 'node:fs'
import { bundledFaces, Fonts, layoutText } from '../../../packages/text/src/index.ts'
import { pageBook } from '../../../apps/desktop/tests/drawing/samples.ts'

export const fonts = new Fonts()
for (const face of bundledFaces) fonts.add(face, readFileSync(`packages/text/fonts/${face.file}`))
export const book = pageBook(1)
const frame = { width: 400, height: 200, inset: 0, columns: 1, columnGap: 0, verticalAlign: 'top' } as const
export const lineOf = (text: string, family: string) => {
  const paragraphs = [{ styleId: 'body', runs: [{ text, look: { family } }] }]
  return layoutText({ id: 's', paragraphs }, book.styles, frame, fonts).lines[0]!
}
