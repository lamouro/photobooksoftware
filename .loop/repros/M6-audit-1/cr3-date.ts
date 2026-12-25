import { box, rawFile } from '../../../packages/photos/tests/files.ts'
import { expect, picture, run } from './run.ts'
const text = '2019:05:06 07:08:09\0'
const exif = Buffer.alloc(26 + text.length)
exif.write('49492a00080000000100', 'hex')
exif.writeUInt16LE(0x9003, 10)
exif.writeUInt16LE(2, 12)
exif.writeUInt32LE(text.length, 14)
exif.writeUInt32LE(26, 18)
exif.write(text, 26, 'latin1')
const cr3 = Buffer.concat([
  box('ftyp', Buffer.from('crx \0\0\0\u0001crx isom', 'latin1')),
  box('moov', box('uuid', Buffer.alloc(16, 1), box('CMT1', rawFile(Buffer.alloc(0), 1)), box('CMT2', exif))),
  box('mdat', await picture(1800, 1200).jpeg().toBuffer()),
])
const { added } = await run({ 'IMG_0001.CR3': cr3 })
expect('date', [added['IMG_0001.CR3']?.photo.takenAt, added['IMG_0001.CR3']?.photo.dateFrom], ['2019-05-06T07:08:09', 'photo'])
