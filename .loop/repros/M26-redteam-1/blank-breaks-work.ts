import { readText } from '@photobook/text'

const bytes = new TextEncoder().encode(`{\\rtf1 ${'\\page\\~'.repeat(100_000)}The end}`)
readText({ kind: 'rtf', bytes })
