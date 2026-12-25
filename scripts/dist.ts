import { createHash } from 'node:crypto'
import {
  createWriteStream,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { ZipFile } from 'yazl'
import { product } from '../packages/core/src/index.ts'
import { filesIn } from './files.ts'
import { installerFiles } from './installer-files.ts'
import { makeNsis } from './nsis.ts'
import { packageApp, unpackedFolder } from './package-app.ts'
import { readMeFirst } from './read-me-first.ts'
import { requestedVersion } from './version.ts'

const release = 'dist/release'
const readMe = 'READ ME FIRST.txt'
const version = requestedVersion()
const setup = `${product.fileName}-Setup-${version}.exe`
const zip = `${product.fileName}-${version}.zip`

await packageApp(version)
rmSync(release, { recursive: true, force: true })
mkdirSync(release, { recursive: true })
const files = filesIn(unpackedFolder)
writeFileSync(`${release}/${readMe}`, readMeFirst(setup, zip))

writeFileSync('dist/files.nsh', installerFiles(resolve(unpackedFolder), files))
const bytes = files.reduce((sum, file) => sum + statSync(`${unpackedFolder}/${file}`).size, 0)
await makeNsis('apps/desktop/installer/setup.nsi', {
  NAME: product.name,
  VERSION: version,
  APP_ID: product.appId,
  PUBLISHER: product.publisher,
  EXTENSION: product.bookExtension,
  ICON: resolve('apps/desktop/assets/app.ico'),
  FILES: resolve('dist/files.nsh'),
  KILOBYTES: String(Math.ceil(bytes / 1024)),
  OUT: resolve(release, setup),
})

const archive = new ZipFile()
const options = { mtime: new Date(2020, 0, 1), mode: 0o100644 }
archive.addFile(`${release}/${readMe}`, readMe, options)
for (const file of files) {
  archive.addFile(`${unpackedFolder}/${file}`, `${product.name}/${file}`, options)
}
archive.end()
await pipeline(archive.outputStream, createWriteStream(`${release}/${zip}`))

const sums = [setup, zip].map(
  (file) =>
    `${createHash('sha256')
      .update(readFileSync(`${release}/${file}`))
      .digest('hex')}  ${file}\n`,
)
writeFileSync(`${release}/SHA256SUMS.txt`, sums.join(''))
