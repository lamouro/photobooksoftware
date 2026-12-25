import { applyCommands, blankPage, type Book, createBook, includedProfiles, makeSpec, type PrinterProfile } from '@photobook/core'
import { checkBook, describeBook } from '@photobook/render/check'
import { Fonts } from '@photobook/text'
import { renderToString } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { PrinterDialog } from '../../../apps/desktop/src/renderer/setup/PrinterDialog.tsx'

const buttons = vi.hoisted(() => new Map<string, () => void>())
vi.mock('../../../apps/desktop/src/renderer/ui/Button.tsx', () => ({
  Button: ({ children, onClick }: { children: unknown; onClick: () => void }) => {
    if (typeof children === 'string') buttons.set(children, onClick)
    return null
  },
}))

const coverStops = (book: Book) =>
  checkBook({ book, drawings: describeBook(book, new Fonts()), fonts: new Fonts() })
    .filter(({ blocks }) => blocks === 'cover')
    .map(({ check }) => check)

test('saving the printer window without new numbers keeps the cover out of date', () => {
  const measured: PrinterProfile = {
    ...includedProfiles[0]!,
    exportedPage: { width: 585, height: 738 },
    exportedCover: { width: 1180, height: 738 },
    spineWidth: 10,
    enteredFor: { pages: 20, paper: 'standard' },
  }
  const spec = makeSpec({ size: '8x10', cover: 'softcover', paper: 'standard', profile: measured })
  const small = createBook(spec)
  const grown = applyCommands(small, [
    { type: 'addPages', at: small.pages.length, pages: Array.from({ length: 100 }, () => blankPage()) },
  ])
  expect(coverStops(small)).toEqual([])
  expect(coverStops(grown)).toEqual(['CHK-3'])
  let saved: PrinterProfile | null = null
  renderToString(
    <PrinterDialog
      spec={grown.spec}
      pages={grown.pages.length}
      units="in"
      onSave={(profile) => {
        saved = profile
      }}
      onClose={() => {}}
    />,
  )
  buttons.get('Save measurements')!()
  expect(saved).toMatchObject({ exportedCover: { width: 1180 }, spineWidth: 10 })
  const after = applyCommands(grown, [
    { type: 'changeBook', values: { spec: { ...grown.spec, profile: saved! } } },
  ])
  expect(coverStops(after)).toEqual(['CHK-3'])
})
