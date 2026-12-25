import { licenseProblems } from '../../../scripts/notices.ts'

const license = '(MIT OR ISC) AND (GPL-3.0-only OR GPL-2.0-only)'
const problems = licenseProblems({ 'node_modules/copyleft': { license } })
console.log(`${license}: ${problems.length ? 'refused' : 'accepted, build goes on'}`)
process.exitCode = problems.length ? 0 : 1
