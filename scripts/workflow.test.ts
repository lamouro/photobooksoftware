import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

const [start = '', ...jobs] = readFileSync('.github/workflows/ci.yml', 'utf8')
  .replaceAll('\r', '')
  .split(/\n(?= {2}(?:secrets|linux|windows):\n)/)
const [secrets = '', ...heavy] = jobs

test('a push to any branch is scanned for secrets', () => {
  expect(start).toContain("  push:\n    branches: ['**']\n")
  expect(secrets).toContain('gitleaks')
  expect(secrets).not.toMatch(/^ {4}if:/m)
})

test('the heavy jobs wait for the scan, skip drafts and see the whole history', () => {
  expect(heavy).toHaveLength(2)
  for (const job of heavy) {
    expect(job).toContain('    needs: secrets\n')
    expect(job).toMatch(/^ {4}if: .*!github\.event\.pull_request\.draft/m)
    expect(job).toContain('fetch-depth: 0')
  }
})
