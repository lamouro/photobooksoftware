import { expect, picture, run } from './run.ts'
const name = 'WhatsApp Image 2023-05-01 at 10.15.22 PM.jpeg'
const { added } = await run({ [name]: await picture().jpeg().toBuffer() })
expect('date', added[name]?.photo.takenAt, '2023-05-01T22:15:22')
