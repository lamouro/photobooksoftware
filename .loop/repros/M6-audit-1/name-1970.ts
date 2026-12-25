import { expect, picture, run } from './run.ts'
const { added } = await run({ '1970-01-01.jpg': await picture().jpeg().toBuffer(), '1970-01-02.jpg': await picture().jpeg().toBuffer() })
expect('2 January', added['1970-01-02.jpg']?.photo.takenAt, '1970-01-02T00:00:00')
expect('1 January', added['1970-01-01.jpg']?.photo.takenAt, '1970-01-01T00:00:00')
