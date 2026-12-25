type Half = 'left' | 'right'

const halfTurn = 100

function halfOf(picture: HTMLCanvasElement, half: Half): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  const width = Math.floor(picture.width / 2)
  canvas.width = width
  canvas.height = picture.height
  canvas.className = `preview-half preview-${half}`
  canvas.getContext('2d')?.drawImage(picture, half === 'left' ? 0 : -(picture.width - width), 0)
  return canvas
}

const turn = (half: HTMLElement, from: number, to: number, easing: string) =>
  half.animate([{ transform: `rotateY(${from}deg)` }, { transform: `rotateY(${to}deg)` }], {
    duration: halfTurn,
    easing,
    fill: 'both',
  })

export async function turnPage(
  stage: HTMLElement,
  before: HTMLCanvasElement,
  after: HTMLCanvasElement,
  isForward: boolean,
): Promise<void> {
  const [leaving, arriving]: Half[] = isForward ? ['right', 'left'] : ['left', 'right']
  const still = halfOf(before, arriving!)
  const lifting = halfOf(before, leaving!)
  const landing = halfOf(after, arriving!)
  const away = isForward ? -90 : 90
  stage.append(still, lifting, landing)
  try {
    landing.hidden = true
    await turn(lifting, 0, away, 'ease-in').finished
    lifting.hidden = true
    landing.hidden = false
    await turn(landing, -away, 0, 'ease-out').finished
  } finally {
    for (const half of [still, lifting, landing]) half.remove()
  }
}
