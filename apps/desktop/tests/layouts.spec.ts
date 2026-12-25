import { mkdirSync, writeFileSync } from 'node:fs'
import { _electron, expect, type Page, test } from '@playwright/test'
import { applyCommands, type Book, type Id, type Story } from '@photobook/core'
import {
  applyLayout,
  applyTheme,
  draftBook,
  type Layout,
  layouts,
  themes,
  usualChoices,
} from '@photobook/layouts'
import { build, type Rolldown } from 'vite'
import { pageId, sampleBook, samplePhoto, shapes } from '../../../packages/layouts/tests/samples.ts'
import type { drawSheet, SheetItem } from './layouts/harness.ts'

declare global {
  var layoutHarness: { drawSheet: typeof drawSheet }
}

type Shown = Omit<SheetItem, 'book'>

const words: Record<Id, string> = {
  heading: 'The long way round',
  quote: 'We stayed until the light went and then stayed a little longer.',
  caption: 'Low tide, seen from the harbour wall',
  chapter: 'The first week',
}
const story = `We came down the hill just after four. The shop was shut, so we ate what was left in the bag and watched the boats come in one after another. `

const filled = (item: Story): Story => ({
  ...item,
  paragraphs: item.paragraphs.map((paragraph) => ({
    ...paragraph,
    runs: paragraph.runs.map((run) =>
      'field' in run && run.field !== 'chapterName'
        ? run
        : { text: words[paragraph.styleId] ?? story.repeat(3) },
    ),
  })),
})

const withWords = (book: Book): Book => ({
  ...book,
  subtitle: 'August 2024',
  photos: Object.fromEntries(
    Object.entries(book.photos).map(([id, photo]) => [
      id,
      { ...photo, caption: 'Low tide, seen from the harbour wall' },
    ]),
  ),
  stories: Object.fromEntries(Object.entries(book.stories).map(([id, item]) => [id, filled(item)])),
})

const photosFrom = (start: number, count: number) =>
  Array.from({ length: count }, (_, index) => `photo-${(start + index) % 40}`)

function apply(book: Book, id: Id, layout: Layout, seed: number): Book {
  const count = layout.slots.filter(({ kind }) => kind === 'photo').length
  const { commands } = applyLayout(book, id, layout, { photoIds: photosFrom(seed, count) })
  return applyCommands(book, commands)
}

const drawingTest = test.extend<{ home: Page }>({
  home: async ({ playwright: _playwright }, use, info) => {
    const [bundle] = (await build({
      configFile: false,
      logLevel: 'error',
      build: {
        write: false,
        minify: false,
        target: 'chrome156',
        lib: {
          entry: 'apps/desktop/tests/layouts/harness.ts',
          formats: ['iife'],
          name: 'layoutHarness',
        },
      },
    })) as Rolldown.RolldownOutput[]
    const app = await _electron.launch({
      args: [
        ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
        `--user-data-dir=${info.outputPath('data')}`,
        'dist/app',
      ],
    })
    const page = await app.firstWindow()
    await page.evaluate(`${bundle?.output[0].code};globalThis.layoutHarness = layoutHarness`)
    await use(page)
    await app.close()
  },
})

async function save(
  home: Page,
  name: string,
  items: SheetItem[],
  options: Parameters<typeof drawSheet>[1],
) {
  const picture = await home.evaluate(
    ([list, settings]) => globalThis.layoutHarness.drawSheet(list, settings),
    [items, options] as const,
  )
  mkdirSync('dist/screens', { recursive: true })
  const bytes = Buffer.from(picture, 'base64')
  writeFileSync(`dist/screens/${name}.png`, bytes)
  expect(bytes.length).toBeGreaterThan(20_000)
}

for (const [shape, spec] of Object.entries(shapes)) {
  drawingTest(`every layout is pictured, ${shape}`, async ({ home }) => {
    let book = sampleBook(spec)
    const pages = layouts.filter(({ kind }) => kind === 'page')
    const spreads = layouts.filter(({ kind }) => kind === 'spread')
    const filler = sampleBook(spec).pages
    const more = Array.from({ length: 5 }, (_, round) =>
      filler.map((page) => ({ ...page, id: `${page.id}-${round}` })),
    ).flat()
    book = applyCommands(book, [{ type: 'addPages', at: 20, pages: more }])
    const items: Shown[] = []
    for (const [index, layout] of pages.entries()) {
      const id = pageId(book, index + 1)
      book = apply(book, id, layout, index * 3)
      items.push({ label: layout.id, pageIds: [id] })
    }
    const pairs: Shown[] = []
    for (const [index, layout] of spreads.entries()) {
      const at = pages.length + 1 + index * 2
      const ids = [pageId(book, at), pageId(book, at + 1)]
      book = apply(book, pageId(book, at), layout, index * 3)
      pairs.push({ label: layout.id, pageIds: ids })
    }
    const options = { columns: 9, scale: 0.28, trimmed: true }
    const shown = withWords(book)
    const on = (list: Shown[]) => list.map((item) => ({ ...item, book: shown }))
    await save(home, `layouts-${shape}-1`, on(items.slice(0, 36)), options)
    await save(home, `layouts-${shape}-2`, on(items.slice(36)), options)
    await save(home, `spreads-${shape}`, on(pairs), { ...options, columns: 4 })
  })
}

const coverTypes = ['softcover', 'hardcover', 'dustjacket', 'layflat'] as const

drawingTest('every cover layout is pictured', async ({ home }) => {
  for (const [shape, spec] of Object.entries(shapes)) {
    const items = layouts
      .filter(({ kind }) => kind === 'cover')
      .map((layout, index): SheetItem => {
        const cover = coverTypes[index % 4]!
        const start = { ...sampleBook({ ...spec, cover }), subtitle: 'August 2024' }
        const themed = applyCommands(start, applyTheme(start, themes[index]!, layouts))
        const book = apply(themed, themed.cover.id, layout, index * 3)
        return {
          label: `${layout.id}, ${cover}, ${themes[index]?.id}`,
          book,
          pageIds: [book.cover.id],
        }
      })
    await save(home, `covers-${shape}`, items, { columns: 3, scale: 0.36, trimmed: true })
  }
})

drawingTest('every theme is pictured on a sample book', async ({ home }) => {
  const photos = Array.from({ length: 46 }, (_, index) =>
    samplePhoto(index, {
      takenAt: new Date(Date.UTC(2024, 7, 1 + (index > 24 ? 6 : 0), 9, index * 20))
        .toISOString()
        .slice(0, 19),
      dateFrom: 'photo',
      rating: index % 6,
    }),
  )
  const shapeList = Object.values(shapes)
  for (const [index, theme] of themes.entries()) {
    const start = { ...sampleBook(shapeList[index % 3], photos), subtitle: 'August 2024' }
    const captions = theme.id === 'field-notes' || theme.id === 'first-year' ? 'date' : 'none'
    const { commands } = draftBook(start, {
      ...usualChoices,
      into: 'replace',
      theme,
      captions,
      seed: index + 1,
    })
    const book = applyCommands(start, commands)
    const pairs = Array.from({ length: book.pages.length / 2 + 1 }, (_, at) => ({
      label: `${2 * at}-${2 * at + 1}`,
      book,
      pageIds: book.pages.slice(Math.max(0, 2 * at - 1), 2 * at + 1).map(({ id }) => id),
    }))
    const items = [{ label: theme.name, book, pageIds: [book.cover.id] }, ...pairs]
    await save(home, `theme-${theme.id}`, items, { columns: 4, scale: 0.3, trimmed: true })
  }
})
