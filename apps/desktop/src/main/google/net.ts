import type { GoogleProblem } from '../../shared/google.ts'

export type Net = {
  fetch: typeof fetch
  sleep: (time: number, signal: AbortSignal) => Promise<unknown>
  open: (address: string, signal: AbortSignal) => Promise<unknown>
  isOffline: () => boolean
}

export class GoogleError extends Error {
  readonly problem: GoogleProblem

  constructor(problem: GoogleProblem) {
    super(problem)
    this.problem = problem
  }
}

const patience = 60_000
const waits = [1000, 4000]
const isBusy = (status: number) => status === 429 || status >= 500

export async function send<T>(
  net: Net,
  address: string,
  init: RequestInit,
  signal: AbortSignal,
  read: (reply: Response, stillHere: () => void) => Promise<T>,
): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    if (net.isOffline()) throw new GoogleError('offline')
    const silence = new AbortController()
    const timer = setTimeout(() => silence.abort(), patience)
    let problem: GoogleProblem = 'busy'
    try {
      const reply = await net.fetch(address, {
        ...init,
        cache: 'no-store',
        credentials: 'omit',
        signal: AbortSignal.any([signal, silence.signal]),
      })
      if (!isBusy(reply.status)) return await read(reply, () => timer.refresh())
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof GoogleError || (error instanceof Error && 'syscall' in error)) {
        throw error
      }
      problem = 'noInternet'
    } finally {
      clearTimeout(timer)
    }
    const wait = waits[tries]
    if (wait === undefined) throw new GoogleError(net.isOffline() ? 'offline' : problem)
    await net.sleep(wait, signal)
  }
}

export async function fieldsOf(reply: Response): Promise<Record<string, unknown>> {
  const body: unknown = await reply.json().catch(() => null)
  return typeof body === 'object' && body !== null ? { ...body } : {}
}
