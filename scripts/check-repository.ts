import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fontsFolder, licenseProblems, lockedPackages, notices } from './notices.ts'
import { privateDetails } from './private-details.ts'

const quotesOthers = new Set(['THIRD-PARTY-NOTICES.md', 'apps/desktop/installer/nsis-license.txt'])
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
  encoding: 'utf8',
})
  .split('\0')
  .filter(
    (path) =>
      path && existsSync(path) && !quotesOthers.has(path) && !path.startsWith(`${fontsFolder}/`),
  )

const problems = [
  ...licenseProblems(lockedPackages()),
  ...files.flatMap((path) => privateDetails(path, readFileSync(path, 'latin1'))),
]
if (readFileSync('THIRD-PARTY-NOTICES.md', 'utf8') !== notices()) {
  problems.push('THIRD-PARTY-NOTICES.md is out of date. Run npm run notices.')
}
if (problems.length) {
  console.error(problems.join('\n'))
  process.exitCode = 1
}
