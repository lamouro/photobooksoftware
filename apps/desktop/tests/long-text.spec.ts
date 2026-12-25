import { expect, type Page, type TestInfo } from '@playwright/test'
import { type Book, isBook, linkedBoxes } from '@photobook/core'
import sharp from 'sharp'
import { word } from '../../../packages/layouts/tests/import-samples.ts'
import { writeZip } from '../../../packages/photos/tests/zips.ts'
import { BookFile } from '../src/main/books/book-file.ts'
import { answerDialogs, bookPath, capture, dropFiles, newWindow, test } from './app.ts'

const slow = { timeout: 60_000 }
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const texts = (page: Page) =>
  page.getByRole('list', { name: 'On this page' }).getByRole('button', { name: /^Text/ })

async function saved(page: Page, info: TestInfo): Promise<Book> {
  await expect(page).toHaveTitle('The crossing – Saved', slow)
  const file = BookFile.open(bookPath(info, 'The crossing'), true)
  const { book } = file.read()
  file.close()
  if (!isBook(book)) throw new Error('The saved book is broken')
  return book
}

const said =
  'The harbour was still grey when we carried the last boxes down the wet stones, and nobody spoke of the extraordinary circumstances that had brought us there. '
const paragraph = (text: string, look = '') =>
  `<w:p><w:pPr>${look}</w:pPr><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`
const heading = (text: string) => paragraph(text, '<w:pStyle w:val="Kop1"/>')
const prose = (count: number) =>
  Array.from({ length: count }, (_, index) =>
    paragraph(`${index + 1}. ${said.repeat(4)}`, '<w:jc w:val="both"/>'),
  ).join('')
const picture = '<w:p><w:r><w:drawing><a:blip r:embed="rId3"/></w:drawing></w:r></w:p>'

test('a trade book takes a Word file, flows it over pages and follows every change', async ({
  started: { app, home },
}, info) => {
  test.setTimeout(240_000)
  const photo = await sharp({
    create: { width: 1500, height: 900, channels: 3, background: '#4f7fa3' },
  })
    .jpeg()
    .toBuffer()
  const file = word(
    `${heading('Leaving')}${prose(3)}${picture}${prose(40)}${heading('The crossing')}${prose(40)}<w:tbl/><w:tbl/>${heading('Home')}${prose(9)}`,
    { 'word/media/one.png': new Uint8Array(photo) },
  )
  if (file.kind !== 'word') throw new Error('The sample is not a Word file')
  const parts = Object.entries(file.parts).map(([name, bytes]) => [name, Buffer.from(bytes)])
  const path = await writeZip(
    info.outputPath('crossing.docx'),
    Object.fromEntries(parts) as Record<string, Buffer>,
  )

  await home.getByRole('button', { name: 'New book' }).first().click()
  await home.getByLabel('Title').fill('The crossing')
  await home.getByRole('radio', { name: /Trade 6 by 9/ }).check()
  await home.getByRole('radio', { name: 'Black and white inside' }).check()
  await home.getByRole('radio', { name: /Blank pages/ }).check()
  await expect(home.getByText('Holds 24 to 480 pages, added in pairs.')).toBeVisible()
  await capture(home, 'long-text-1-new-book')
  const page = await newWindow(app, () => button(home, 'Create book').click())
  expect((await saved(page, info)).spec).toMatchObject({ size: 'trade-6x9', inside: 'mono' })

  await answerDialogs(app, [path])
  await button(page, 'File').click()
  await page.getByRole('menuitem', { name: 'Import text…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Import text' })
  await expect(dialog).toContainText('crossing.docx')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await dropFiles(page, page.locator('.book-editor'), [path])
  await expect(dialog).toContainText('96 paragraphs, 3 chapters, and 1 picture')
  await expect(dialog).toContainText('2 tables')
  await capture(page, 'long-text-2-import')
  await dialog.getByRole('button', { name: 'Add to book' }).click()
  await expect(dialog).toHaveCount(0, slow)

  const book = await saved(page, info)
  const story = Object.values(book.stories).find(({ addsPages }) => addsPages)!
  expect(book.pages.length).toBeGreaterThan(24)
  expect(book.chapters.map(({ name }) => name)).toEqual(['Leaving', 'The crossing', 'Home'])
  const pictured = story.paragraphs.find(({ photoId }) => photoId)
  expect(book.photos[pictured?.photoId ?? '']).toMatchObject({ width: 1500, height: 900 })
  await texts(page).first().focus()
  await capture(page, 'long-text-3-flow')

  await button(page, 'Next pages (Page Down)').click()
  await texts(page).first().focus()
  await expect(page.getByText(/^Box 2 of \d+ for this text\.$/)).toBeVisible()
  await capture(page, 'long-text-4-linked')

  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Text on the page')).toBeFocused()
  await page.keyboard.press('Control+End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('The very last words.')
  const after = await saved(page, info)
  const links = linkedBoxes(after, story.id)
  await expect(page.getByLabel('Text on the page')).toBeFocused()
  await expect(
    page.getByText(new RegExp(`^Box \\d+ of ${links.length} for this text\\.$`)),
  ).toBeVisible()
  await capture(page, 'long-text-5-end')
  await page.keyboard.press('Control+Home')
  await page.keyboard.type('Now ')
  await expect(page.getByRole('button', { name: 'Page 1', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  const last = await saved(page, info)
  expect(JSON.stringify(last.stories[story.id]?.paragraphs[0])).toContain('Now Leaving')
  expect(JSON.stringify(last.stories[story.id]?.paragraphs.at(-1))).toContain('very last words')
  expect(last.chapters[0]?.name).toBe('Now Leaving')
})

test('a box that is too full goes on to the next page, and boxes link and come apart', async ({
  started: { app, home },
}, info) => {
  await home.getByRole('button', { name: 'New book' }).first().click()
  await home.getByLabel('Title').fill('The crossing')
  await home.getByRole('radio', { name: /Blank pages/ }).check()
  const page = await newWindow(app, () => button(home, 'Create book').click())
  await expect(page).toHaveTitle('The crossing – Saved')
  await button(page, 'Next pages (Page Down)').click()
  await page.keyboard.press('t')
  await expect(page.getByLabel('Text on the page')).toBeFocused()
  await page.keyboard.insertText(said.repeat(12))
  await expect(page.getByText('This text is longer than its box.')).toBeVisible()
  await capture(page, 'long-text-6-overflow')
  await button(page, 'Continue on the next page').click()
  let book = await saved(page, info)
  const [storyId = ''] = Object.keys(book.stories)
  expect(linkedBoxes(book, storyId)).toHaveLength(2)
  await capture(page, 'long-text-7-goes-on')
  await button(page, 'Add pages until the text fits').click()
  book = await saved(page, info)
  expect(book.stories[storyId]?.addsPages).toBe(true)
  await expect(page.getByText('This text is longer than its box.')).toHaveCount(0)
  const count = linkedBoxes(book, storyId).length
  expect(count).toBeGreaterThan(2)

  await page.getByRole('switch', { name: 'Add pages until the text fits' }).uncheck()
  await page.keyboard.press('Escape')
  await button(page, 'Pages 4 and 5').click()
  await texts(page).nth(1).focus()
  await page.keyboard.press('Control+d')
  await expect(page.getByText('The copy has the whole text.')).toBeVisible()
  await capture(page, 'long-text-7-copied')
  await page.keyboard.press('Control+z')
  await expect(texts(page)).toHaveCount(2)
  await texts(page).nth(0).focus()
  await texts(page).nth(1).focus()
  await button(page, 'Start separate text here').click()
  book = await saved(page, info)
  expect(Object.keys(book.stories)).toHaveLength(2)
  await page.keyboard.press('Control+a')
  await expect(button(page, 'Link boxes')).toBeVisible()
  await capture(page, 'long-text-8-two')
  await button(page, 'Link boxes').click()
  expect(Object.keys((await saved(page, info)).stories)).toEqual([storyId])
})
