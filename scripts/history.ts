import { execFileSync } from 'node:child_process'
import { privateDetails, quotesOthers } from './private-details.ts'

const alreadyPublished = new Set([
  '0138e12729acf3855ede215ae31d15781f704acc',
  '614455025a147789455b4b6e9966209d3be6f734',
])
const noReply = /^(?:noreply@(?:github|anthropic)\.com|[^@\s]+@users\.noreply\.github\.com)$/

function git(folder: string, args: string[], input = ''): Buffer {
  return execFileSync('git', args, { cwd: folder, input, maxBuffer: Infinity })
}

function commitProblems(folder: string, tip: string): string[] {
  return git(folder, ['log', '-z', '--format=%H%n%ae%n%ce%n%B', tip])
    .toString()
    .split('\0')
    .filter(Boolean)
    .flatMap((commit) => {
      const [hash = '', author = '', committer = '', ...message] = commit.split('\n')
      if (alreadyPublished.has(hash)) return []
      const name = `commit ${hash.slice(0, 7)}`
      const text = message.filter((line) => !line.startsWith('Claude-Session: ')).join('\n')
      return [
        ...(noReply.test(author) && noReply.test(committer)
          ? []
          : [`${name} does not use a no-reply address`]),
        ...privateDetails(`${name} message`, text),
      ]
    })
}

function fileProblems(folder: string, tip: string): string[] {
  const names = new Map(
    git(folder, ['rev-list', '--objects', tip])
      .toString()
      .split('\n')
      .filter((line) => line.includes(' '))
      .map((line) => [line.slice(0, line.indexOf(' ')), line.slice(line.indexOf(' ') + 1)]),
  )
  const packed = git(folder, ['cat-file', '--batch'], [...names.keys(), ''].join('\n'))
  const problems: string[] = []
  let at = 0
  for (const [hash, path] of names) {
    const start = packed.indexOf('\n', at) + 1
    const [, type, size] = packed.toString('latin1', at, start).split(' ')
    const end = start + Number(size)
    if (type === 'blob' && !quotesOthers.has(path)) {
      const text = packed.toString('latin1', start, end)
      problems.push(...privateDetails(`${path} in history (${hash.slice(0, 7)})`, text))
    }
    at = end + 1
  }
  return problems
}

export function historyProblems(folder: string, tip: string): string[] {
  return [...commitProblems(folder, tip), ...fileProblems(folder, tip)]
}
