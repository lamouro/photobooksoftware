import { execFileSync } from 'node:child_process'
import { cpSync, rmSync, writeFileSync } from 'node:fs'
import { builtinModules } from 'node:module'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { build, type InlineConfig } from 'vite'
import { product } from '../packages/core/src/index.ts'

export const appFolder = 'dist/app'
const source = 'apps/desktop/src'

const node = (entry: string, folder: string, format: 'es' | 'cjs', file: string): InlineConfig => ({
  configFile: false,
  logLevel: 'warn',
  publicDir: false,
  resolve: {
    alias: { '#binary-trie': resolve('node_modules/unicode-properties/binaryTrie.browser.js') },
  },
  ssr: { noExternal: true, external: ['electron', 'sharp', ...builtinModules] },
  build: {
    ssr: entry,
    outDir: `${appFolder}/${folder}`,
    target: 'node24',
    minify: true,
    rolldownOptions: { output: { format, entryFileNames: file } },
  },
})

const renderer: InlineConfig = {
  configFile: false,
  logLevel: 'warn',
  root: `${source}/renderer`,
  plugins: [
    react(),
    {
      name: 'product-name',
      transformIndexHtml: (html) => html.replaceAll('%PRODUCT_NAME%', product.name),
    },
  ],
  build: {
    outDir: '../../../../dist/app/renderer',
    target: 'chrome156',
    modulePreload: { polyfill: false },
    emptyOutDir: true,
    assetsInlineLimit: 0,
  },
}

export async function bundleApp(version: string): Promise<void> {
  rmSync(appFolder, { recursive: true, force: true })
  await build(node(`${source}/main/index.ts`, 'main', 'es', 'index.js'))
  await build(node(`${source}/preload/index.ts`, 'preload', 'cjs', 'index.cjs'))
  await build(node('packages/photos/src/worker.ts', 'photos', 'es', 'worker.js'))
  await build(node('packages/export/src/worker.ts', 'export', 'es', 'worker.js'))
  await build(renderer)
  cpSync('packages/text/fonts', `${appFolder}/renderer/fonts`, { recursive: true })
  cpSync('packages/export/assets', `${appFolder}/export/assets`, { recursive: true })
  cpSync('apps/desktop/sample/sample.pbook', `${appFolder}/sample.pbook`)
  cpSync('packages/photos/assets', `${appFolder}/assets`, { recursive: true })
  cpSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', `${appFolder}/renderer/pdf/worker.mjs`)
  cpSync('node_modules/pdfjs-dist/wasm', `${appFolder}/renderer/pdf`, {
    recursive: true,
    filter: (file) => !/quickjs|\.wasm$/i.test(file),
  })
  const manifest = {
    name: product.fileName.toLowerCase(),
    productName: product.name,
    version,
    author: product.publisher,
    license: 'MIT',
    type: 'module',
    main: 'main/index.js',
    built: execFileSync('git', ['log', '-1', '--format=%cs'], { encoding: 'utf8' }).trim(),
  }
  writeFileSync(`${appFolder}/package.json`, JSON.stringify(manifest))
}
