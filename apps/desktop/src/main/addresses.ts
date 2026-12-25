const hosts = new Set(['api.anthropic.com', 'oauth2.googleapis.com', 'photospicker.googleapis.com'])
const googlePhotoHost = /^lh\d\.googleusercontent\.com$/

export function mayLeave(address: string): boolean {
  const { protocol, hostname, port, username, password } = new URL(address)
  return (
    protocol === 'https:' &&
    !port &&
    !username &&
    !password &&
    (hosts.has(hostname) || googlePhotoHost.test(hostname))
  )
}
