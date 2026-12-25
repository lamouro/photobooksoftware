type Price = { input: number; output: number }
type Model = {
  name: string
  needsRetention: boolean
  hasFallbacks: boolean
  prices: [Price & { promptUpTo?: number }, ...Price[]]
}

export const pricesRead = 'December 2026'

export const models = {
  'claude-opus-5-6': {
    name: 'Claude Opus 5.6',
    needsRetention: true,
    hasFallbacks: true,
    prices: [{ input: 4, output: 20 }],
  },
  'claude-haiku-5-5': {
    name: 'Claude Haiku 5.5',
    needsRetention: false,
    hasFallbacks: false,
    prices: [
      { promptUpTo: 100_000, input: 0.1, output: 0.5 },
      { input: 0.5, output: 2.5 },
    ],
  },
} as const satisfies Record<string, Model>

export type ModelId = keyof typeof models
export const usualPickModel: ModelId = 'claude-haiku-5-5'
export const modelIds = Object.keys(models) as ModelId[]

const fallbackPrices: Record<string, Price> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-opus-5': { input: 5, output: 25 },
  'claude-opus-4-8': { input: 5, output: 25 },
}
const highestPrice: Price = { input: 5, output: 25 }

export type Usage = { model: string; input: number; output: number }

function priceOf({ model, input }: Usage): Price {
  const known: Model | undefined = models[model as ModelId]
  if (!known) return fallbackPrices[model] ?? highestPrice
  const [first, longer] = known.prices
  return input > (first.promptUpTo ?? Infinity) && longer ? longer : first
}

export function costOf(usage: Usage): number {
  const { input, output } = priceOf(usage)
  return (usage.input * input + usage.output * output) / 1_000_000
}
