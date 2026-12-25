import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'

const density = 300
const longestSide = 9000
const mostPixels = 100_000_000
const longestWait = 60_000
const quality = 0.95

GlobalWorkerOptions.workerSrc = '/pdf/worker.mjs'

async function inTime<Result>(work: Promise<Result>): Promise<Result> {
  const { promise, reject } = Promise.withResolvers<never>()
  const wait = setTimeout(() => reject(new Error('The PDF takes too long to draw')), longestWait)
  try {
    return await Promise.race([work, promise])
  } finally {
    clearTimeout(wait)
  }
}

export async function drawPages(
  data: Uint8Array,
  numbers: number[],
  onPage: (number: number, picture: Uint8Array) => Promise<void>,
  signal: AbortSignal,
): Promise<void> {
  const loading = getDocument({
    data,
    maxImageSize: mostPixels,
    useWasm: false,
    wasmUrl: new URL('/pdf/', location.href).href,
    useSystemFonts: true,
  })
  const stop = () => void loading.destroy()
  signal.addEventListener('abort', stop, { once: true })
  try {
    const pdf = await inTime(loading.promise)
    for (const number of numbers) {
      if (signal.aborted) return
      const page = await inTime(pdf.getPage(number))
      const whole = page.getViewport({ scale: 1 })
      const scale = Math.min(density / 72, longestSide / Math.max(whole.width, whole.height))
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await inTime(page.render({ canvas, viewport, background: '#fff', intent: 'print' }).promise)
      page.cleanup()
      const picture = await new Promise<Blob | null>((done) =>
        canvas.toBlob(done, 'image/jpeg', quality),
      )
      if (!picture) throw new Error('The page could not be drawn')
      if (signal.aborted) return
      await onPage(number, new Uint8Array(await picture.arrayBuffer()))
    }
  } finally {
    signal.removeEventListener('abort', stop)
    await loading.destroy()
  }
}
