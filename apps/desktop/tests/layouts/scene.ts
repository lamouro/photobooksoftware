type Context = OffscreenCanvasRenderingContext2D
type Random = () => number

function randomFrom(seed: number): Random {
  let state = seed * 7919 + 13
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  }
}

function wash(context: Context, height: number, stops: string[]) {
  const gradient = context.createLinearGradient(0, 0, 0, height)
  stops.forEach((color, index) => gradient.addColorStop(index / (stops.length - 1), color))
  return gradient
}

function ridge(context: Context, random: Random, base: number, rise: number, color: string) {
  const { width, height } = context.canvas
  const phases = [random() * 9, random() * 9, random() * 9]
  context.beginPath()
  context.moveTo(0, height)
  for (let x = 0; x <= width; x += 4) {
    const wave = phases.reduce(
      (sum, phase, index) =>
        sum + Math.sin((x / width) * (3 + index * 5) + phase) / (1 + index * 1.6),
      0,
    )
    context.lineTo(x, height * base - wave * height * rise)
  }
  context.lineTo(width, height)
  context.fillStyle = color
  context.fill()
}

function sea(context: Context, random: Random) {
  const { width, height } = context.canvas
  context.fillStyle = wash(context, height, ['#7fa9c4', '#d6dfe0', '#f1dcc0'])
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#fff4dc'
  context.beginPath()
  context.arc(width * (0.2 + random() * 0.6), height * 0.33, height * 0.045, 0, 7)
  context.fill()
  context.fillStyle = wash(context, height, ['#3f6f84', '#5b8d9c', '#2e5566'])
  context.fillRect(0, height * 0.5, width, height)
  context.fillStyle = '#ffffff30'
  for (let index = 0; index < 60; index++) {
    const y = height * (0.52 + random() * 0.4)
    context.fillRect(random() * width, y, width * 0.12 * random(), 1.5)
  }
  ridge(context, random, 0.93, 0.03, '#cdb694')
}

function hills(context: Context, random: Random) {
  const { width, height } = context.canvas
  context.fillStyle = wash(context, height, ['#a9c3d2', '#eef0ea'])
  context.fillRect(0, 0, width, height)
  ridge(context, random, 0.45, 0.1, '#93a8ad')
  ridge(context, random, 0.6, 0.08, '#6d8a7c')
  ridge(context, random, 0.75, 0.06, '#4b6b50')
  ridge(context, random, 0.9, 0.04, '#2f4a34')
}

function person(context: Context, random: Random) {
  const { width, height } = context.canvas
  const walls = ['#c8b8a4', '#9fb0a6', '#b9a9b0', '#8d9fae']
  context.fillStyle = wash(context, height, [walls[Math.floor(random() * 4)] ?? '', '#6f665d'])
  context.fillRect(0, 0, width, height)
  const x = width * (0.4 + random() * 0.2)
  const size = Math.min(width, height)
  const coats = ['#37474f', '#7a3b2e', '#e2d3b8', '#46603f']
  context.fillStyle = coats[Math.floor(random() * 4)] ?? ''
  context.beginPath()
  context.ellipse(x, height, size * 0.32, height * 0.42, 0, 0, 7)
  context.fill()
  context.fillStyle = '#c99a78'
  context.beginPath()
  context.ellipse(x, height * 0.42, size * 0.12, size * 0.15, 0, 0, 7)
  context.fill()
  context.fillStyle = '#3a2a22'
  context.beginPath()
  context.ellipse(x, height * 0.42 - size * 0.05, size * 0.13, size * 0.12, 0, Math.PI, 0)
  context.fill()
}

function table(context: Context, random: Random) {
  const { width, height } = context.canvas
  context.fillStyle = wash(context, height, ['#8a6242', '#6c4a30'])
  context.fillRect(0, 0, width, height)
  const foods = ['#c4573a', '#d9a441', '#6f8f4e', '#e8dcc4', '#9b3d3d']
  for (let index = 0; index < 5; index++) {
    const x = random() * width
    const y = random() * height
    const size = Math.min(width, height) * (0.13 + random() * 0.1)
    for (const [share, color] of [
      [1, '#efe9df'],
      [0.82, '#dfd7ca'],
      [0.6, foods[index] ?? ''],
    ] as const) {
      context.fillStyle = color
      context.beginPath()
      context.arc(x, y, size * share, 0, 7)
      context.fill()
    }
  }
}

function street(context: Context, random: Random) {
  const { width, height } = context.canvas
  context.fillStyle = wash(context, height, ['#2c3e57', '#b9806b', '#e8b98a'])
  context.fillRect(0, 0, width, height)
  for (let x = 0; x < width;) {
    const block = width * (0.07 + random() * 0.1)
    const top = height * (0.3 + random() * 0.4)
    context.fillStyle = ['#1f2733', '#2b3442', '#39404d'][Math.floor(random() * 3)] ?? ''
    context.fillRect(x, top, block, height)
    context.fillStyle = '#f0c97a'
    for (let row = top + 10; row < height; row += 14) {
      for (let at = x + 5; at < x + block - 6; at += 10) {
        if (random() < 0.3) context.fillRect(at, row, 4, 6)
      }
    }
    x += block
  }
}

const scenes = [sea, person, hills, table, person, street, sea, hills]

export function scene(context: Context, seed: number): void {
  scenes[seed % scenes.length]?.(context, randomFrom(seed))
}
