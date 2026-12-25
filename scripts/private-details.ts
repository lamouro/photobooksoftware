const rules: [string, RegExp][] = [
  ['a home folder', /(?:\/home\/|\/Users\/|\b[A-Z]:\\+Users\\+)(?!runner\b)[a-z0-9\u0080-\uffff]/i],
  [
    'an email address',
    /\b(?!noreply@)[\w.+-]+@(?!(?:users\.)?noreply\.|example\.)(?:[a-z0-9-]+\.)+[a-z]{2,}\b/i,
  ],
  ['a private session link', /claude\.ai\/(?:code\/|chat\/|artifact|share\/)/i],
  [
    'a key',
    /sk-ant-[\w-]{16,}|\bgh[pousr]_\w{30,}|\bgithub_pat_\w{40,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[\w-]{35}|\bxox[abprs]-[\w-]{20,}|\bGOCSPX-[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  ],
]

const isInBinary = (kind: string, text: string) =>
  kind === 'an email address' && text.includes('\0')

const quoted = new Set(['THIRD-PARTY-NOTICES.md', 'apps/desktop/installer/nsis-license.txt'])

export const quotesOthers = (path: string): boolean =>
  quoted.has(path) || path.startsWith('packages/text/fonts/')

export function privateDetails(path: string, text: string): string[] {
  const wanted = rules.filter(([kind]) => !isInBinary(kind, text))
  return text
    .split('\n')
    .flatMap((line, index) =>
      wanted
        .filter(([, pattern]) => pattern.test(line))
        .map(([kind]) => `${path}:${index + 1} contains ${kind}`),
    )
}
