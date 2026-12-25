import { spawn, spawnSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { ownMemory } from './memory.ts'

test('a running process holds memory', () => {
  expect(ownMemory(process.pid, 1234)).toBeGreaterThan(1000)
})

test.runIf(process.platform === 'linux')('a process that has ended holds nothing', async () => {
  expect(ownMemory(spawnSync('true').pid, 1234)).toBe(0)
  const parent = spawn('sh', ['-c', 'sleep 0 & echo $!; exec sleep 20'])
  const ended = Number(await new Promise((told) => parent.stdout.once('data', told)))
  await expect.poll(() => ownMemory(ended, 1234), { timeout: 10_000 }).toBe(0)
  parent.kill()
})
