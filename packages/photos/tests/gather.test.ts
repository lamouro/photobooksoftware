import { type Dirent, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type * as Files from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, vi } from 'vitest'
import { gather } from '../src/gather.ts'

const asLink = (entry: Dirent) =>
  Object.assign(entry, {
    isFile: () => false,
    isDirectory: () => false,
    isSymbolicLink: () => true,
  })

vi.mock('node:fs/promises', async (original) => {
  const real = await original<typeof Files>()
  const readdir = async (folder: string, options?: { withFileTypes: true }) =>
    options ? (await real.readdir(folder, options)).map(asLink) : real.readdir(folder)
  return { ...real, readdir }
})

test('cloud files and folders that Windows reports as links are still found', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'gather-'))
  mkdirSync(join(folder, 'album'))
  writeFileSync(join(folder, 'album/a.jpg'), 'a')
  writeFileSync(join(folder, 'b.jpg'), 'b')
  const { files, linked, unreadable } = await gather([folder])
  rmSync(folder, { recursive: true })
  expect(files).toEqual([join(folder, 'album', 'a.jpg'), join(folder, 'b.jpg')])
  expect([...linked, ...unreadable]).toEqual([])
})
