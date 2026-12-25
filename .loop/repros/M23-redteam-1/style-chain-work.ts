import { readText } from '@photobook/text'
import { word } from '../../../packages/layouts/tests/import-samples.ts'

const many = 10_000
const styles = Array.from(
  { length: many },
  (_, at) => `<w:style w:styleId="s${at}"><w:name w:val="n"/><w:basedOn w:val="s${at + 1}"/></w:style>`,
)
readText(
  word('<w:p><w:pPr><w:pStyle w:val="s0"/></w:pPr><w:r><w:t>a</w:t></w:r></w:p>'.repeat(many), {
    'word/styles.xml': `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${styles.join('')}</w:styles>`,
  }),
)
