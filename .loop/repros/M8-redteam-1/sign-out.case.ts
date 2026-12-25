import { expect, test } from 'vitest'
import { setUp, vault } from '../M8-audit-1/desk.ts'

test('sign out never says it revoked access at Google when it did not', async () => {
  let isLocked = false
  const { account, adding, google } = await setUp([], {
    decryptStringAsync: (bytes) =>
      isLocked ? Promise.reject(new Error('locked')) : vault.decryptStringAsync(bytes),
  })
  expect(await adding.test(new AbortController().signal)).toBeNull()
  isLocked = true
  const saysRevoked = await account.signOut(new AbortController().signal)
  const wasAsked = google.seen.some(({ address }) => address.endsWith('/revoke'))
  expect(saysRevoked).toBe(wasAsked)
})
