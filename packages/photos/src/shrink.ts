import { Helper } from './helper.ts'
import type { Small } from './messages.ts'

const timeLimit = 30_000

export class Shrinker {
  #helper: Helper
  #longestSide: number

  constructor(file: string | URL, longestSide: number) {
    this.#helper = new Helper(file, new AbortController().signal)
    this.#longestSide = longestSide
  }

  async small(bytes: Uint8Array): Promise<Small | undefined> {
    const request = { shrink: bytes, longestSide: this.#longestSide }
    const answer = await this.#helper.ask(request, timeLimit)
    return answer.kind === 'small' ? answer : undefined
  }

  close(): Promise<void> {
    return this.#helper.close()
  }
}
