import { fonts, lineOf } from './setup.ts'
const wrong: string[] = []
for (const family of ['Poppins', 'PT Serif', 'Abril Fatface', 'Caveat Brush', 'Italiana']) {
  const text = 'caf\u00e8'
  const face = fonts.choices({ family, weight: 400, italic: false })[0]!
  if (!fonts.font(face).hasGlyphForCodePoint(0xe8)) throw new Error('bad premise')
  const used = lineOf(text.normalize('NFD'), family).runs.map((run) => run.face.family)
  if (used.some((name) => name !== family)) wrong.push(`${family}: ${used.join(' + ')}`)
}
console.log(wrong.join('\n'))
process.exit(wrong.length ? 1 : 0)
