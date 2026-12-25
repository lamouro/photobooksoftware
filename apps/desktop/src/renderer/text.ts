import { product } from '@photobook/core'

export const text = {
  newBook: 'New book',
  openBook: 'Open book',
  makeFirstBook: 'Make your first book',
  trySample: 'Try the sample book',
  early: `This early version can’t make books yet. It shows that ${product.name} installs and opens.`,
  version: (version: string) => `Version ${version}`,
}
