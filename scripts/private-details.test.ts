import { expect, test } from 'vitest'
import { privateDetails } from './private-details.ts'

const cases: [string[], string][] = [
  [['/home', '/someone/book'], 'a home folder'],
  [['C:', '\\Users\\someone'], 'a home folder'],
  [['C:', '\\\\Users\\\\someone'], 'a home folder'],
  [['C:', '\\Users\\Émile'], 'a home folder'],
  [['/home', '/Łukasz/book'], 'a home folder'],
  [['/Users', '/李雷'], 'a home folder'],
  [['someone', '@mail.test'], 'an email address'],
  [['https://claude.', 'ai/code/session_1'], 'a private session link'],
  [['sk-', 'ant-', 'a'.repeat(20)], 'a key'],
  [['AI', 'za', 'b'.repeat(35)], 'a key'],
  [['-----BEGIN RSA', ' PRIVATE KEY-----'], 'a key'],
]

test.each(cases)('case %# is found with its line, without its value', (parts, kind) => {
  const text = `first\n${parts.join('')}`
  for (const read of [text, Buffer.from(text).toString('latin1')]) {
    expect(privateDetails('notes.txt', read)).toEqual([`notes.txt:2 contains ${kind}`])
  }
})

test.each([
  '%LOCALAPPDATA%\\Programs',
  'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
  'vite@8.4.6',
  '@photobook/core',
  '1234+someone@users.noreply.github.com',
  'noreply@github.com',
])('%s is fine', (value) => {
  expect(privateDetails('notes.txt', value)).toEqual([])
})
