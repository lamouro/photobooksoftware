import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { text } from '../src/renderer/text.ts'

const folder = join(import.meta.dirname, '..')
const files = globSync(['src/renderer/**/{text,words,draft-text,pages,shortcuts}.ts'], {
  cwd: folder,
})
const strings = files.flatMap((file) =>
  (readFileSync(join(folder, file), 'utf8').match(/'[^'\n]*'|`[^`]*`/g) ?? []).map((words) => ({
    file,
    words: words.slice(1, -1).replaceAll(/\$\{[^}]*\}/g, '…'),
  })),
)
const sentences = strings.filter(({ words }) => / /.test(words) && /^[A-Z“…]/.test(words))

test('messages follow the wording rules', () => {
  expect(sentences.length).toBeGreaterThan(300)
  const broken = sentences.filter(
    ({ file, words }) =>
      /!(?!\w)|\boops\b|\bsorry\b|\bassets?\b|\berror\b|0x|\bcode \d/i.test(words) ||
      (/\bproject\b/i.test(words) && !/google|help\/pages/.test(file)),
  )
  expect(broken).toEqual([])
  expect(strings.filter(({ words }) => /^ok(ay)?$/i.test(words))).toEqual([])
})

const damaged = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    name: `${index}.jpg`,
    reason: 'damaged' as const,
  }))

test('photos that failed are told apart from the ones that are ready', () => {
  const summary = {
    added: 212,
    duplicates: 0,
    skipped: [],
    cancelled: 0,
    failure: null,
    photoIds: [],
    albums: [],
    sentIds: [],
    lastPhotos: [],
  }
  expect(text.imported({ ...summary, skipped: damaged(2) })).toBe(
    '2 photos couldn’t be read. The other 212 are ready.',
  )
  expect(text.imported({ ...summary, added: 1, skipped: damaged(1) })).toBe(
    '1 photo couldn’t be read. The other 1 is ready.',
  )
  expect(text.imported({ ...summary, added: 0, skipped: damaged(1) })).toBe(
    '0 added, 1 couldn’t be read',
  )
})
