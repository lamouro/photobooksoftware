import { join } from 'node:path'
import { expect, test } from 'vitest'
import { installerFiles } from './installer-files.ts'

test('installs every file and removes only those, deepest folder first', () => {
  expect(installerFiles('/app', ['a.exe', 'x/y/b.dll', 'x/$c.txt']).split('\n')).toEqual([
    '!macro INSTALL_FILES',
    'SetOutPath "$INSTDIR"',
    `File "${join('/app', 'a.exe')}"`,
    'SetOutPath "$INSTDIR\\x"',
    `File "${join('/app', 'x/$$c.txt')}"`,
    'SetOutPath "$INSTDIR\\x\\y"',
    `File "${join('/app', 'x/y/b.dll')}"`,
    'SetOutPath "$INSTDIR"',
    '!macroend',
    '!macro REMOVE_FILES',
    'SetOutPath "$TEMP"',
    'Delete "$INSTDIR\\a.exe"',
    'Delete "$INSTDIR\\x\\y\\b.dll"',
    'Delete "$INSTDIR\\x\\$$c.txt"',
    'RMDir "$INSTDIR\\x\\y"',
    'RMDir "$INSTDIR\\x"',
    '!macroend',
    '',
  ])
})
