import { readText } from '@photobook/text'

export const readRtf = (body: string) =>
  readText({ kind: 'rtf', bytes: Uint8Array.from(body, (letter) => letter.charCodeAt(0)) })
export const wordsOf = ({ paragraphs }: ReturnType<typeof readRtf>) =>
  paragraphs.map(({ runs }) => runs.map((run) => ('text' in run ? run.text : '')).join(''))
