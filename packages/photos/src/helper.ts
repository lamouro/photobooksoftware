import { type EventEmitter, once } from 'node:events'
import { Worker } from 'node:worker_threads'
import type { Answer, Request, Shrink, ShrinkAnswer } from './messages.ts'

export type Thread = EventEmitter & {
  postMessage: (request: Request | Shrink) => void
  terminate: () => Promise<number>
}
export type StartThread = string | URL | (() => Thread)
type Cancelled = { kind: 'cancelled' }

export class Helper {
  #from: StartThread
  #stop: AbortSignal
  #thread: Thread | undefined

  constructor(from: StartThread, stop: AbortSignal) {
    this.#from = from
    this.#stop = stop
  }

  ask(request: Request, timeLimit?: number): Promise<Answer | Cancelled>
  ask(request: Shrink, timeLimit?: number): Promise<ShrinkAnswer | Cancelled>
  async ask(request: Request | Shrink, timeLimit?: number) {
    const answered = new AbortController()
    const thread = (this.#thread ??= this.#start())
    const signals = [this.#stop, answered.signal]
    if (timeLimit !== undefined) signals.push(AbortSignal.timeout(timeLimit))
    const options = { signal: AbortSignal.any(signals) }
    const reply = once(thread, 'message', options)
    const end = once(thread, 'exit', options)
    try {
      thread.postMessage(request)
      const [answer] = await Promise.race([reply, end])
      if (typeof answer !== 'object') throw new Error('The worker ended')
      return answer
    } catch {
      await this.close()
      return this.#stop.aborted ? { kind: 'cancelled' } : { kind: 'skipped', reason: 'damaged' }
    } finally {
      answered.abort()
      void Promise.allSettled([reply, end])
    }
  }

  async close(): Promise<void> {
    await this.#thread?.terminate()
    this.#thread = undefined
  }

  #start(): Thread {
    const from = this.#from
    const thread = typeof from === 'function' ? from() : new Worker(from)
    const forget = () => {
      if (this.#thread === thread) this.#thread = undefined
    }
    thread.on('error', forget)
    thread.on('exit', forget)
    return thread
  }
}
