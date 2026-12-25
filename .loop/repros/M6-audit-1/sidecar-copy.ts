import { expect, picture, run } from './run.ts'
const side = (timestamp: string) => JSON.stringify({ photoTakenTime: { timestamp } })
const { added } = await run({
  'IMG_1.jpg': await picture().jpeg().toBuffer(),
  'IMG_1(1).jpg': await picture().png().toBuffer(),
  'IMG_1.jpg.supplemental-metadata.json': side('1000000000'),
  'IMG_1.jpg.supplemental-metadata(1).json': side('1500000000'),
})
expect('IMG_1.jpg', added['IMG_1.jpg']?.photo.takenAt, '2001-09-09T01:46:40Z')
