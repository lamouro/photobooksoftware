import { execFileSync } from 'node:child_process'
import { createSocket } from 'node:dgram'
import { cpSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { createServer } from 'node:net'
import { networkInterfaces, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron } from '@playwright/test'

const ip = Object.values(networkInterfaces()).flat().find((a) => a && a.family === 'IPv4' && !a.internal)?.address
if (!ip) throw new Error('no local address')
let datagrams = 0
let connections = 0
const udp = createSocket('udp4').on('message', () => datagrams++)
await new Promise<void>((done) => udp.bind(0, ip, done))
const tcp = createServer((s) => { connections++; s.on('error', () => {}); s.destroy() })
await new Promise<void>((done) => tcp.listen(0, ip, done))
const udpPort = udp.address().port
const tcpPort = (tcp.address() as { port: number }).port

const data = mkdtempSync(join(tmpdir(), 'pb-rtc-'))
const copy = join(data, 'copy')
for (const part of ['apps', 'packages', 'scripts', 'package.json']) cpSync(part, join(copy, part), { recursive: true })
symlinkSync(resolve('node_modules'), join(copy, 'node_modules'))
execFileSync(process.execPath, ['scripts/bundle.ts'], { cwd: copy, stdio: 'inherit' })
const app = await _electron.launch({
  args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), `--user-data-dir=${join(data, 'profile')}`, join(copy, 'dist/app')],
})
try {
  const page = await app.firstWindow()
  await page.waitForLoadState()
  const blocked = await page.evaluate((url) => fetch(url).then(() => false, () => true), `http://${ip}:${tcpPort}/`)
  console.log(`fetch blocked: ${blocked}`)
  {
    await page.evaluate(async (url) => {
      if (!('RTCPeerConnection' in globalThis)) return
      try {
        const peer = new RTCPeerConnection({ iceServers: [{ urls: url }] })
        peer.createDataChannel('x')
        await peer.setLocalDescription(await peer.createOffer())
      } catch {}
    }, `stun:${ip}:${udpPort}`)
  }
  await page.waitForTimeout(4000)
} finally {
  await app.close()
  udp.close()
  tcp.close()
  rmSync(data, { recursive: true, force: true })
}
console.log(`listener outside the app received ${datagrams} UDP packets and ${connections} TCP connections`)
process.exitCode = datagrams + connections ? 1 : 0
