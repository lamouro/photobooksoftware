import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, run } from './run.ts'
const plain = readFileSync(join(import.meta.dirname, 'dated.heic'))
const table = plain.indexOf('iloc') + 12
const direct = (shift: number) => {
  const bytes = Buffer.from(plain)
  for (const item of [table, table + 18]) {
    bytes.writeUInt32BE(plain.readUInt32BE(item + 4) + shift, item + 10)
    bytes.writeUInt32BE(0, item + 4)
  }
  return bytes
}
const ftyp = (brands: string) => {
  const head = Buffer.alloc(8 + brands.length)
  head.writeUInt32BE(head.length)
  head.write(`ftyp${brands}`, 4, 'latin1')
  return head
}
const withBrands = (brands: string) => {
  const head = ftyp(brands)
  return Buffer.concat([head, direct(head.length - 28).subarray(28)])
}
const files = {
  'control.heic': withBrands('heic\0\0\0\0mif1heicmiaf'),
  'camera 10-bit.hif': withBrands('heix\0\0\0\0mif1heixmiaf'),
  'phone many brands.heic': withBrands('heic\0\0\0\0mif1MiHAMiHBheixMiHEMiPrmiafheictmap'),
}
const { added } = await run(files)
for (const name of Object.keys(files)) expect(name, added[name]?.photo.takenAt, '2019-05-06T07:08:09+02:00')
