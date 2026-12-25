import { readText } from '@photobook/text'
import { word } from '../../../packages/layouts/tests/import-samples.ts'

const styles = Array.from(
  { length: 64 },
  (_, at) =>
    `<w:style w:type="paragraph" w:styleId="s${at}"><w:basedOn w:val="s${at + 1}"/><w:rPr>${'<w:x/>'.repeat(14)}</w:rPr></w:style>`,
).join('')
readText(
  word(
    `<w:p><w:pPr><w:pStyle w:val="s0"/></w:pPr>${'<w:r/>'.repeat(1_500_000)}<w:r><w:t>a</w:t></w:r></w:p>`,
    {
      'word/styles.xml': `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${styles}</w:styles>`,
    },
  ),
)
