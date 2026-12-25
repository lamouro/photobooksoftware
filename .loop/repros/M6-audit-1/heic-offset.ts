import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { expect, run } from './run.ts'
const bytes = readFileSync(join(import.meta.dirname, 'dated.heic'))
const { exif } = await sharp(bytes).metadata()
if (!exif?.includes('2019:05:06 07:08:09')) throw new Error('the sample lost its date')
const { added } = await run({ 'a.heic': bytes })
expect('date', [added['a.heic']?.photo.takenAt, added['a.heic']?.photo.dateFrom], ['2019-05-06T07:08:09+02:00', 'photo'])
