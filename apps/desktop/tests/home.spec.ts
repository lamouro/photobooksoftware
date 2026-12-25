import { createSocket } from 'node:dgram'
import { createServer } from 'node:http'
import { type AddressInfo, createServer as createTcpServer } from 'node:net'
import {
  _electron,
  type ElectronApplication,
  expect,
  type Page,
  test as base,
} from '@playwright/test'
import { product } from '@photobook/core'
import type { Bridge } from '../src/shared/bridge.ts'
import root from '../../../package.json' with { type: 'json' }

declare global {
  interface Window {
    photobook: Bridge
  }
}

type Fixtures = {
  scale: number
  network: { port: number; requests: string[] }
  app: ElectronApplication
  home: Page
}

const test = base.extend<Fixtures>({
  scale: [1, { option: true }],
  network: async ({ scale: _scale }, use) => {
    const requests: string[] = []
    const server = createServer((request, reply) => {
      requests.push(request.url ?? '')
      reply.writeHead(502).end()
    })
    server.on('connect', (request, socket) => {
      requests.push(request.url ?? '')
      socket.end('HTTP/1.1 502 Refused\r\n\r\n')
    })
    await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
    await use({ port: (server.address() as AddressInfo).port, requests })
    server.close()
  },
  app: async ({ scale, network }, use, info) => {
    const linux = process.platform === 'linux' ? ['--no-sandbox'] : []
    const app = await _electron.launch({
      args: [
        ...linux,
        `--user-data-dir=${info.outputPath('data')}`,
        `--force-device-scale-factor=${scale}`,
        `--proxy-server=127.0.0.1:${network.port}`,
        'dist/app',
      ],
    })
    await use(app)
    await app.close()
    expect(network.requests).toEqual([])
  },
  home: async ({ app }, use) => use(await app.firstWindow()),
})

test('opens to Home with its empty state', async ({ app, home }) => {
  await expect(home).toHaveTitle(product.name)
  await expect(home.getByRole('heading', { name: 'Make your first book' })).toBeVisible()
  await expect(home.getByText(`Version ${root.version}`)).toBeVisible()
  await expect(home.getByRole('button')).toHaveText([
    'New book',
    'Open book',
    'Try the sample book',
    'New book',
  ])
  const window = await app.browserWindow(home)
  await expect.poll(() => window.evaluate((shown) => shown.isVisible())).toBe(true)
})

test('the page cannot reach the system', async ({ home }) => {
  expect(
    await home.evaluate(() => ['require', 'process', 'module'].filter((k) => k in globalThis)),
  ).toEqual([])
  expect(await home.evaluate(() => Object.keys(window.photobook))).toEqual(['version'])
})

test('the page cannot leave the app or load anything from outside', async ({ app, home }) => {
  const address = home.url()
  expect(await home.evaluate(() => window.open('https://example.com'))).toBeNull()
  await home.evaluate(() => location.assign('https://example.com'))
  await home.evaluate(() => {
    const link = document.createElement('a')
    link.href = 'file:///etc/hosts'
    document.body.append(link)
    link.click()
  })
  expect(app.windows()).toHaveLength(1)
  expect(await home.evaluate(() => window.photobook.version())).toBe(root.version)
  expect(home.url()).toBe(address)

  const fromPage = await home.evaluate(() =>
    fetch('https://example.com').then(
      () => 'loaded',
      () => 'blocked',
    ),
  )
  expect(fromPage).toBe('blocked')
  const fromMain = await app.evaluate(({ session }) =>
    session.defaultSession.fetch('https://example.com').then(
      () => 'loaded',
      (error: Error) => error.message,
    ),
  )
  expect(fromMain).toBe('net::ERR_BLOCKED_BY_CLIENT')
})

for (const from of ['page', 'frame'] as const) {
  test(`a ${from} cannot reach outside through WebRTC`, async ({ home }) => {
    let reached = 0
    const udp = createSocket('udp4').on('message', () => reached++)
    await new Promise<void>((ready) => udp.bind(0, '127.0.0.1', ready))
    const tcp = createTcpServer((socket) => {
      reached++
      socket.on('error', () => {}).destroy()
    })
    await new Promise<void>((ready) => tcp.listen(0, '127.0.0.1', ready))
    const servers = [
      { urls: `stun:127.0.0.1:${udp.address().port}` },
      {
        urls: `turn:127.0.0.1:${(tcp.address() as AddressInfo).port}?transport=tcp`,
        username: 'name',
        credential: 'word',
      },
    ]
    await expect(home.getByRole('heading')).toBeVisible()
    const attempt = home.evaluate(
      async ({ iceServers, inFrame }) => {
        const frame = document.body.appendChild(document.createElement('iframe'))
        const scope = inFrame ? (frame.contentWindow as Window & typeof globalThis) : globalThis
        const peer = new scope.RTCPeerConnection({ iceServers })
        peer.createDataChannel('data')
        await peer.setLocalDescription(await peer.createOffer())
      },
      { iceServers: servers, inFrame: from === 'frame' },
    )
    if (from === 'frame') await attempt.catch(() => {})
    else await attempt
    await new Promise((done) => setTimeout(done, 3000))
    udp.close()
    tcp.close()
    expect(reached).toBe(0)
  })
}

test('pages carry the content policy and unknown files are refused', async ({ app, home }) => {
  await expect(home).toHaveTitle(product.name)
  const replies = await app.evaluate(({ session }) =>
    Promise.all(
      ['index.html', 'missing.html', '..%2f..%2fpackage.json'].map(async (path) => {
        const reply = await session.defaultSession.fetch(`app://photobook/${path}`)
        return [reply.status, reply.headers.get('content-security-policy')] as const
      }),
    ),
  )
  expect(replies.map(([status]) => status)).toEqual([200, 404, 404])
  expect(replies[0]?.[1]).toContain("default-src 'none'")
})

test('nothing is requested from the internet while the app sits open', async ({ home }) => {
  await expect(home.getByRole('heading')).toBeVisible()
  await home.waitForTimeout(8000)
})

for (const scale of [1, 2]) {
  test.describe(`at ${scale * 100}%`, () => {
    test.use({ scale })

    for (const colorScheme of ['light', 'dark'] as const) {
      test(`Home fits the smallest window, ${colorScheme}`, async ({ app, home }, info) => {
        await home.emulateMedia({ colorScheme })
        await expect(home.getByRole('heading')).toBeVisible()
        const window = await app.browserWindow(home)
        await window.evaluate((shown) => shown.setSize(1100, 700))
        const fits = await home.evaluate(() => {
          const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.documentElement
          return scrollWidth <= clientWidth && scrollHeight <= clientHeight
        })
        expect(fits).toBe(true)
        expect(await home.evaluate(() => devicePixelRatio)).toBe(scale)
        await home.screenshot({ path: info.outputPath('home.png') })
      })
    }
  })
}
