import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

const folder = join(import.meta.dirname, '../src/renderer')
const files = globSync('**/*.{css,tsx}', { cwd: folder }).filter((file) => file !== 'tokens.css')

test('raw colors and sizes live only in tokens.css', () => {
  const raw = files.flatMap((file) =>
    (
      readFileSync(`${folder}/${file}`, 'utf8').match(
        /#[\da-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\(|\b(?:[3-9]|\d{2,})px\b|style=/gi,
      ) ?? []
    ).map((value) => `${file}: ${value}`),
  )
  expect(raw).toEqual([])
})

test('every token used exists', () => {
  const tokens = readFileSync(`${folder}/tokens.css`, 'utf8')
  const used = files.flatMap(
    (file) => readFileSync(`${folder}/${file}`, 'utf8').match(/(?<=var\()--[\w-]+/g) ?? [],
  )
  expect(used.filter((name) => !tokens.includes(`${name}:`))).toEqual([])
})
