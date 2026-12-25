import { rawFile } from '../../../packages/photos/tests/files.ts'
import { expect, picture, run } from './run.ts'
const { added } = await run({ 'a.dng': rawFile(await picture(1800, 1200).jpeg().toBuffer(), 5) })
expect('upright size', [added['a.dng']?.photo.width, added['a.dng']?.photo.height], [1200, 1800])
