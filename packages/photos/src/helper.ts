import { once } from 'node:events'
import { Worker } from 'node:worker_threads'
import type { Answer, Request, Shrink, ShrinkAnswer } from './messages.ts'

type Cancelled = { kind: 'cancelled' }

export class Helper {
  #file: string | URL
  #stop: AbortSignal
  #thread: Worker | undefined

  constructor(file: string | URL, stop: AbortSignal) {
    this.#file = file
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

  #start(): Worker {
    const thread = new Worker(this.#file)
    const forget = () => {
      if (this.#thread === thread) this.#thread = undefined
    }
    return thread.on('error', forget).on('exit', forget)
  }
}
