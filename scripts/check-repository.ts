import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { historyProblems } from './history.ts'
import { licenseProblems, lockedPackages, notices } from './notices.ts'
import { privateDetails, quotesOthers } from './private-details.ts'

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
  encoding: 'utf8',
})
  .split('\0')
  .filter((path) => path && existsSync(path) && !quotesOthers.has(path))

const isTestMerge = /^refs\/pull\/\d+\/merge$/.test(process.env.GITHUB_REF ?? '')
const problems = [
  ...licenseProblems(lockedPackages()),
  ...files.flatMap((path) => privateDetails(path, readFileSync(path, 'latin1'))),
  ...historyProblems('.', isTestMerge ? 'HEAD^2' : 'HEAD'),
]
if (readFileSync('THIRD-PARTY-NOTICES.md', 'utf8') !== notices()) {
  problems.push('THIRD-PARTY-NOTICES.md is out of date. Run npm run notices.')
}
if (problems.length) {
  console.error(problems.join('\n'))
  process.exitCode = 1
}
