import { readText } from '@photobook/text'
import { word } from '../../../packages/layouts/tests/import-samples.ts'

readText(word(`<w:p><w:r><w:t>a</w:t></w:r></w:p><a ${'b'.repeat(400_000)}/>`))
