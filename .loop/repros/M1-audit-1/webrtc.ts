import { mkdtempSync, rmSync } from 'node:fs'
import { createSocket } from 'node:dgram'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron } from '@playwright/test'

let packets = 0
const outside = createSocket('udp4').on('message', () => packets++)
await new Promise<void>((ready) => outside.bind(0, '127.0.0.1', ready))
const data = mkdtempSync(join(tmpdir(), 'webrtc-'))
const app = await _electron.launch({ args: ['--no-sandbox', `--user-data-dir=${data}`, 'dist/app'] })
const home = await app.firstWindow()
await home.getByRole('heading').waitFor()
await home.evaluate(async (port) => {
  if (!('RTCPeerConnection' in globalThis)) return
  const peer = new RTCPeerConnection({ iceServers: [{ urls: `stun:127.0.0.1:${port}` }] })
  peer.createDataChannel('data')
  await peer.setLocalDescription(await peer.createOffer())
}, outside.address().port)
await new Promise((done) => setTimeout(done, 3000))
await app.close()
outside.close()
rmSync(data, { recursive: true, force: true })
console.log(`${packets} packets left the page for an address not on the list`)
process.exitCode = packets ? 1 : 0
