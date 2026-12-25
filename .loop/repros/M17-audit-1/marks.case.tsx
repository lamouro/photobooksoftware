import { includedProfiles, makeSpec } from '@photobook/core'
import { renderToString } from 'react-dom/server'
import { expect, test } from 'vitest'
import { PrinterDialog } from '../../../apps/desktop/src/renderer/setup/PrinterDialog.tsx'
import { text } from '../../../apps/desktop/src/renderer/setup/text.ts'

const shown = (id: string) => {
  const profile = includedProfiles.find((each) => each.id === id)!
  const spec = makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile })
  return renderToString(
    <PrinterDialog spec={spec} pages={20} units="in" onSave={() => {}} onClose={() => {}} />,
  )
}

test('crop marks are offered for the home and generic profiles, not for a book printer', () => {
  expect(shown('generic')).toContain(text.cropMarks)
  expect(shown('home')).toContain(text.cropMarks)
  expect(shown('blurb-style')).not.toContain(text.cropMarks)
})
