import { cpSync } from 'node:fs'
import { isDeveloperFile } from './contents.ts'
import { lockedPackages, needs, shippedPackages } from './notices.ts'
import { partFolder } from './parts.ts'

const separateParts = ['sharp', 'libheif-js']
const unused =
  /^node_modules\/libheif-js\/(libheif|(index|wasm|wasm-bundle)\.js|libheif-wasm\/libheif-bundle\.m?js)$/

export function copyParts(target: string): void {
  const shipped = new Map(shippedPackages(lockedPackages()))
  const paths = new Set(separateParts.map((name) => `node_modules/${name}`))
  for (const path of paths) {
    const entry = shipped.get(path) ?? {}
    for (const name of needs(entry)) {
      const part = [`${path}/node_modules/${name}`, `node_modules/${name}`].find((each) =>
        shipped.has(each),
      )
      if (part) paths.add(part)
    }
    const from = partFolder(path, entry)
    cpSync(from, `${target}/${path}`, {
      recursive: true,
      filter: (file) => {
        const inside = path + file.replaceAll('\\', '/').slice(from.length)
        return !unused.test(inside) && !isDeveloperFile(inside) && inside !== `${path}/node_modules`
      },
    })
  }
}
