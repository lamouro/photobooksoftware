import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { FuseV1Options, FuseVersion, flipFuses } from '@electron/fuses'
import { packager } from '@electron/packager'
import checksums from 'electron/checksums.json' with { type: 'json' }
import electron from 'electron/package.json' with { type: 'json' }
import { product } from '../packages/core/src/index.ts'
import { appFolder, bundleApp } from './bundle-app.ts'
import { checkContents } from './contents.ts'
import { copyParts } from './copy-parts.ts'
import { licenseProblems, lockedPackages, notices } from './notices.ts'

export const unpackedFolder = `dist/${product.name}-win32-x64`
const extras = 'dist/extras'

export async function packageApp(version: string): Promise<void> {
  const problems = licenseProblems(lockedPackages())
  if (problems.length) throw new Error(problems.join('\n'))
  await bundleApp(version)
  copyParts(appFolder)
  mkdirSync(extras, { recursive: true })
  copyFileSync('LICENSE', `${extras}/LICENSE.txt`)
  writeFileSync(`${extras}/THIRD-PARTY-NOTICES.txt`, notices())
  copyFileSync('apps/desktop/assets/book.ico', `${extras}/book.ico`)

  await packager({
    dir: appFolder,
    out: 'dist',
    name: product.name,
    platform: 'win32',
    arch: 'x64',
    electronVersion: electron.version,
    download: { checksums },
    appVersion: version,
    appCopyright: product.publisher,
    icon: 'apps/desktop/assets/app.ico',
    win32metadata: { CompanyName: product.publisher, FileDescription: product.name },
    extraResource: ['LICENSE.txt', 'THIRD-PARTY-NOTICES.txt', 'book.ico'].map(
      (file) => `${extras}/${file}`,
    ),
    asar: { unpack: '{**/*.{node,dll},**/node_modules/libheif-js/**}' },
    prune: false,
    overwrite: true,
    quiet: true,
  })

  await flipFuses(`${unpackedFolder}/${product.name}.exe`, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.GrantFileProtocolExtraPrivileges]: false,
  })
  checkContents(unpackedFolder)
}
