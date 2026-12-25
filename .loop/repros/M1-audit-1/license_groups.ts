import { licenseProblems } from '../../../scripts/notices.ts'

const problems = licenseProblems({
  'node_modules/part': { license: '(MIT OR ISC) AND (GPL-3.0-only OR AGPL-3.0-only)' },
})
console.log(problems.length ? 'refused' : 'a part that always needs GPL or AGPL was accepted')
process.exitCode = problems.length ? 0 : 1
