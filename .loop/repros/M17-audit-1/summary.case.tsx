import { createBook, includedProfiles, makeSpec } from '@photobook/core'
import { checkBook, describeBook } from '@photobook/render/check'
import { Fonts } from '@photobook/text'
import { renderToString } from 'react-dom/server'
import { expect, test } from 'vitest'
import { ExportWindow } from '../../../apps/desktop/src/renderer/export/ExportWindow.tsx'

test('the summary line does not promise a cover that cannot be made', () => {
  const profile = {
    ...includedProfiles.find(({ id }) => id === 'generic')!,
    exportedPage: { width: 594, height: 738 },
  }
  const book = createBook(makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile }))
  const warnings = checkBook({ book, drawings: describeBook(book, new Fonts()), fonts: new Fonts() })
  const html = renderToString(
    <ExportWindow
      book={book}
      sessionId="session"
      check={{ warnings, failed: false, busy: false }}
      beforeExport={() => Promise.resolve(true)}
      onShowCheck={() => {}}
      onNext={() => {}}
      onClose={() => {}}
    />,
  )
  const [summary = ''] = /<p role="status">[^<]*/.exec(html) ?? []
  expect(summary).toContain('pages.pdf')
  expect(summary).not.toContain('cover.pdf')
})
