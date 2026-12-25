import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'

export type Picked = {
  name: string
  bytes: Buffer
  type?: 'PHOTO' | 'VIDEO'
  createTime?: string
  isGone?: boolean
}
type Reply = { status: number; body?: object | Buffer }
type Seen = { method: string; address: string; body: string }
type Session = { isPicked: boolean; polls: number }

export const client = {
  id: '123456789012-madeupfortests0wxyz.apps.googleusercontent.com',
  secret: ['GOCSPX', 'made-up-for-tests-only-00'].join('-'),
}
const scope = 'https://www.googleapis.com/auth/photospicker.mediaitems.readonly'
const random = (start: string) => `${start}${randomBytes(12).toString('hex')}`

const refusal = (code: number, status: string, reason?: string): Reply => ({
  status: code,
  body: {
    error: {
      code,
      message: 'Refused',
      status,
      ...(reason && {
        details: [
          {
            '@type': 'type.googleapis.com/google.rpc.ErrorInfo',
            reason,
            domain: 'googleapis.com',
            metadata: { service: 'photospicker.googleapis.com' },
          },
        ],
      }),
    },
  },
})
const oauthRefusal = (error: string, status = 400): Reply => ({
  status,
  body: { error, error_description: 'Refused' },
})

async function bodyOf(request: IncomingMessage): Promise<string> {
  const parts: Buffer[] = []
  for await (const part of request) parts.push(part)
  return Buffer.concat(parts).toString()
}

export async function startStandIn(photos: Picked[]) {
  const plan = {
    browser: 'finish' as 'finish' | 'closed' | 'declined',
    interval: '0.02s',
    timeout: '1800s',
    granted: scope,
    apiOff: false,
    linksUsable: Infinity,
    lostAfter: Infinity,
    busy: 0,
    revokeOnDownload: false,
    pageSize: 2,
  }
  const seen: Seen[] = []
  const opened: string[] = []
  const codes = new Map<string, { redirect: string; challenge: string }>()
  const refreshes = new Set<string>()
  const accesses = new Set<string>()
  const sessions = new Map<string, Session>()
  let round = 0

  const issue = (extra: object = {}): Reply => {
    const access = random('ya29.')
    accesses.add(access)
    return {
      status: 200,
      body: {
        access_token: access,
        expires_in: 3920,
        scope: plan.granted,
        token_type: 'Bearer',
        ...extra,
      },
    }
  }

  function token(body: string): Reply {
    const given = Object.fromEntries(new URLSearchParams(body))
    if (given.client_id !== client.id || given.client_secret !== client.secret)
      return oauthRefusal('invalid_client', 401)
    if (given.grant_type === 'refresh_token')
      return refreshes.has(given.refresh_token ?? '') ? issue() : oauthRefusal('invalid_grant')
    const known = codes.get(given.code ?? '')
    codes.delete(given.code ?? '')
    const challenge = createHash('sha256')
      .update(given.code_verifier ?? '')
      .digest('base64url')
    if (known?.challenge !== challenge || known.redirect !== given.redirect_uri)
      return oauthRefusal('invalid_grant')
    const refresh = random('1//')
    refreshes.add(refresh)
    return issue({ refresh_token: refresh })
  }

  function session(id: string): Reply {
    const { isPicked } = sessions.get(id) ?? {}
    return {
      status: 200,
      body: {
        id,
        pickerUri: `https://photos.google.com/picker/${id}`,
        expireTime: new Date(Date.now() + 864e5).toISOString(),
        mediaItemsSet: isPicked,
        ...(!isPicked && {
          pollingConfig: { pollInterval: plan.interval, timeoutIn: plan.timeout },
        }),
      },
    }
  }

  function list(query: URLSearchParams): Reply {
    const id = query.get('sessionId') ?? ''
    if (!sessions.get(id)?.isPicked) return refusal(400, 'FAILED_PRECONDITION')
    const from = Number(query.get('pageToken') ?? 0)
    if (!from) round += 1
    const to = from + plan.pageSize
    const mediaItems = photos.slice(from, to).map((each, index) => ({
      id: `item-${from + index}`,
      createTime: each.createTime ?? '2020-05-06T07:08:09Z',
      type: each.type ?? 'PHOTO',
      mediaFile: {
        baseUrl: `https://lh3.googleusercontent.com/ppa/${round}/${from + index}`,
        mimeType: each.type === 'VIDEO' ? 'video/mp4' : 'image/jpeg',
        filename: each.name,
        mediaFileMetadata: { width: 900, height: 600 },
      },
    }))
    return {
      status: 200,
      body: { mediaItems, ...(to < photos.length && { nextPageToken: `${to}` }) },
    }
  }

  function picker(method: string, { pathname, searchParams }: URL): Reply {
    if (plan.apiOff) return refusal(403, 'PERMISSION_DENIED', 'SERVICE_DISABLED')
    if (pathname === '/v1/mediaItems') return list(searchParams)
    const id = pathname.split('/')[3] ?? ''
    if (method === 'POST') {
      const made = random('session-')
      sessions.set(made, { isPicked: false, polls: 0 })
      return session(made)
    }
    if (!sessions.has(id)) return refusal(404, 'NOT_FOUND')
    if (method === 'GET') return session(id)
    sessions.delete(id)
    return { status: 200, body: {} }
  }

  function photo(pathname: string): Reply {
    const [, made, index] = /^\/ppa\/(\d+)\/(\d+)=d$/.exec(pathname) ?? []
    const chosen = photos[Number(index)]
    if (plan.revokeOnDownload) {
      refreshes.clear()
      accesses.clear()
      return refusal(401, 'UNAUTHENTICATED')
    }
    if (!chosen || chosen.isGone || Number(made) !== round || plan.linksUsable <= 0)
      return { status: 403 }
    plan.linksUsable -= 1
    if (plan.linksUsable <= 0) {
      round += 1
      plan.linksUsable = Infinity
    }
    return { status: 200, body: chosen.bytes }
  }

  function answer(method: string, address: URL, authorization: string, body: string): Reply {
    const place = `${address.host}${address.pathname}`
    if (plan.busy > 0) {
      plan.busy -= 1
      return refusal(503, 'UNAVAILABLE')
    }
    if (place === 'oauth2.googleapis.com/token') return token(body)
    if (place === 'oauth2.googleapis.com/revoke') {
      return refreshes.delete(new URLSearchParams(body).get('token') ?? '')
        ? { status: 200, body: {} }
        : oauthRefusal('invalid_token')
    }
    if (!accesses.has(authorization.replace('Bearer ', ''))) return refusal(401, 'UNAUTHENTICATED')
    return address.host === 'lh3.googleusercontent.com'
      ? photo(address.pathname)
      : picker(method, address)
  }

  const server = createServer((request, reply) => {
    void (async () => {
      const { method = '', headers } = request
      if (headers['x-visit']) {
        reply.end()
        await visit(String(headers['x-visit']))
        return
      }
      const address = new URL(String(headers['x-address']))
      const body = await bodyOf(request)
      if (plan.lostAfter <= 0) {
        request.socket.destroy()
        return
      }
      plan.lostAfter -= 1
      seen.push({ method, address: address.href, body })
      const { status, body: content = {} } = answer(
        method,
        address,
        headers.authorization ?? '',
        body,
      )
      const isPicture = Buffer.isBuffer(content)
      reply.writeHead(status, {
        'Content-Type': isPicture ? 'image/jpeg' : 'application/json; charset=UTF-8',
      })
      reply.end(isPicture ? content : JSON.stringify(content))
    })()
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo

  async function visit(address: string): Promise<void> {
    opened.push(address)
    const { host, pathname, searchParams } = new URL(address)
    if (plan.browser === 'closed') return
    if (host === 'photos.google.com') {
      const found = sessions.get(pathname.split('/')[2] ?? '')
      if (found) found.isPicked = true
      return
    }
    if (host !== 'accounts.google.com') return
    const redirect = searchParams.get('redirect_uri') ?? ''
    const back = new URLSearchParams({ state: searchParams.get('state') ?? '' })
    if (plan.browser === 'declined') back.set('error', 'access_denied')
    else {
      const code = random('4/')
      codes.set(code, { redirect, challenge: searchParams.get('code_challenge') ?? '' })
      back.set('code', code)
      back.set('scope', scope)
    }
    await (await fetch(`${redirect}/?${back}`)).text()
  }

  return {
    port,
    plan,
    seen,
    opened,
    sessions,
    visit,
    endAccess: () => accesses.clear(),
    endSignIn: () => refreshes.clear(),
    fetch: (async (input, init) => {
      const headers = new Headers(init?.headers)
      headers.set('x-address', new Request(input).url)
      return fetch(`http://127.0.0.1:${port}`, { ...init, headers })
    }) as typeof fetch,
    close: () => {
      server.close()
      server.closeAllConnections()
    },
  }
}
