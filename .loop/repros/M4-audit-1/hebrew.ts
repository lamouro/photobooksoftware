import { lineOf } from './setup.ts'
const glyphs = lineOf('\u05e9\u05dc\u05d5\u05dd', 'Lato').runs.flatMap((run) => run.glyphs)
const at = (letter: string) => glyphs.find(({ id, text }) => id && text === letter)?.x
const [first, last] = [at('\u05e9'), at('\u05dd')]
console.log({ first, last })
process.exit(first !== undefined && last !== undefined && first < last ? 1 : 0)
