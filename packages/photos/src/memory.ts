export const memoryLimit = 1024 ** 3

export class Memory {
  #limit: number
  #free: number
  #waiting: (() => void)[] = []

  constructor(limit: number) {
    this.#limit = limit
    this.#free = limit
  }

  async take(amount: number): Promise<() => void> {
    const share = Math.min(amount, this.#limit)
    while (this.#free < share) {
      await new Promise<void>((wake) => {
        this.#waiting.push(wake)
      })
    }
    this.#free -= share
    return () => {
      this.#free += share
      for (const wake of this.#waiting.splice(0)) wake()
    }
  }
}
