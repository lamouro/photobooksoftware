import { join, posix } from 'node:path'

const escape = (path: string) => path.replaceAll('$', '$$$$')
const installed = (path: string) =>
  `"$INSTDIR${path === '.' ? '' : `\\${escape(path).replaceAll('/', '\\')}`}"`

function parents(file: string): string[] {
  const folder = posix.dirname(file)
  return folder === '.' ? [] : [...parents(folder), folder]
}

const macro = (name: string, lines: string[]) =>
  [`!macro ${name}`, ...lines, '!macroend', ''].join('\n')

export function installerFiles(source: string, files: string[]): string {
  const folders = [...new Set(files.flatMap(parents))].toSorted()
  const install = ['.', ...folders].flatMap((folder) => [
    `SetOutPath ${installed(folder)}`,
    ...files
      .filter((file) => posix.dirname(file) === folder)
      .map((file) => `File "${escape(join(source, file))}"`),
  ])
  const remove = [
    'SetOutPath "$TEMP"',
    ...files.map((file) => `Delete ${installed(file)}`),
    ...folders.toReversed().map((folder) => `RMDir ${installed(folder)}`),
  ]
  return (
    macro('INSTALL_FILES', [...install, `SetOutPath ${installed('.')}`]) +
    macro('REMOVE_FILES', remove)
  )
}
