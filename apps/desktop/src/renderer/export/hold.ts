let ask: (() => void) | null = null

export function holdWindow(work: () => void): () => void {
  ask = work
  return () => {
    ask = null
  }
}

export function isHeld(): boolean {
  ask?.()
  return ask !== null
}
