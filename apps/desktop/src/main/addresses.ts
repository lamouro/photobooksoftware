const hosts = new Set(['api.anthropic.com', 'oauth2.googleapis.com', 'photospicker.googleapis.com'])
const localModelAddresses = new Set(
  ['chat', 'show', 'tags'].map((name) => `http://127.0.0.1:11434/api/${name}`),
)
const googlePhotoHost = /^lh\d\.googleusercontent\.com$/

export function mayLeave(address: string): boolean {
  const { protocol, hostname, port, username, password } = new URL(address)
  if (localModelAddresses.has(address)) return true
  return (
    protocol === 'https:' &&
    !port &&
    !username &&
    !password &&
    (hosts.has(hostname) || googlePhotoHost.test(hostname))
  )
}
