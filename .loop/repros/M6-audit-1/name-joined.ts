import { expect, picture, run } from './run.ts'
const { added } = await run({ 'IMG20230501123344.jpg': await picture().jpeg().toBuffer() })
const { takenAt, dateFrom } = added['IMG20230501123344.jpg']?.photo ?? {}
expect('date', [takenAt, dateFrom], ['2023-05-01T12:33:44', 'filename'])
