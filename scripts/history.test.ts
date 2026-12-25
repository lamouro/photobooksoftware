import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { historyProblems } from './history.ts'

const noReply = '1+someone@users.noreply.github.com'
const personal = ['someone', 'mail.test'].join('@')
let folder: string

function git(...args: string[]): void {
  execFileSync('git', args, { cwd: folder })
}

function commit(message: string, author = noReply, committer = noReply): void {
  git('add', '-A')
  execFileSync('git', ['commit', '-q', '--allow-empty', '--no-gpg-sign', '-m', message], {
    cwd: folder,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Someone',
      GIT_AUTHOR_EMAIL: author,
      GIT_COMMITTER_NAME: 'Someone',
      GIT_COMMITTER_EMAIL: committer,
    },
  })
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'history-'))
  git('init', '-q')
  git('config', 'core.autocrlf', 'false')
  writeFileSync(join(folder, 'fine.txt'), 'fine\n')
  commit('Start')
})

afterEach(() => rmSync(folder, { recursive: true, force: true }))

test('a clean history has no problems', () => {
  const link = ['https://claude.', 'ai/code/session_1'].join('')
  commit(`Next\n\nClaude-Session: ${link}`)
  expect(historyProblems(folder, 'HEAD')).toEqual([])
})

test.each([
  ['author', personal, noReply],
  ['committer', noReply, personal],
  ['machine', 'someone@computer', noReply],
])('a private %s address is found and not shown', (_name, author, committer) => {
  commit('Next', author, committer)
  const problems = historyProblems(folder, 'HEAD')
  expect(problems).toEqual([
    expect.stringMatching(/^commit [0-9a-f]{7} does not use a no-reply address$/),
  ])
  expect(historyProblems(folder, 'HEAD^')).toEqual([])
})

test('an address in a commit message is found', () => {
  commit(`Next\n\nCo-authored-by: Someone <${personal}>`)
  expect(historyProblems(folder, 'HEAD')).toEqual([
    expect.stringMatching(/^commit [0-9a-f]{7} message:3 contains an email address$/),
  ])
})

test('details in a file that was removed later are found', () => {
  const note = join(folder, 'a note é.txt')
  writeFileSync(note, `first\n${['', 'home', 'Émile'].join('/')}\n${personal}\n`)
  commit('Add')
  rmSync(note)
  commit('Remove')
  expect(historyProblems(folder, 'HEAD')).toEqual([
    expect.stringMatching(/^a note é\.txt in history \([0-9a-f]{7}\):2 contains a home folder$/),
    expect.stringMatching(/^a note é\.txt in history \([0-9a-f]{7}\):3 contains an email address$/),
  ])
})
