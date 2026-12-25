import { mkdirSync, renameSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { expect, picture, run } from './run.ts'
let real = ''
const { result } = await run({ 'a.jpg': await picture().jpeg().toBuffer(), 'b.jpg': await picture().jpeg().toBuffer() }, (dir) => {
  real = `${dir}-real`
  mkdirSync(real)
  renameSync(join(dir, 'b.jpg'), join(real, 'b.jpg'))
  symlinkSync(join(real, 'b.jpg'), join(dir, 'b.jpg'))
})
expect('files listed in the result', result.outcomes.length, 2)
rmSync(real, { recursive: true })
