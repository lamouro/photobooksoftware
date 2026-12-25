import { Worker } from 'node:worker_threads'

export async function endsIn(seconds: number, file: string): Promise<void> {
  const worker = new Worker(new URL(file, import.meta.url), { resourceLimits: { maxOldGenerationSizeMb: 1500 } })
  const wait = setTimeout(() => {
    console.error(`still reading after ${seconds} seconds`)
    process.exit(1)
  }, seconds * 1000)
  worker.on('error', (error) => {
    if ((error as NodeJS.ErrnoException).code !== 'ERR_WORKER_OUT_OF_MEMORY') return
    console.error('out of memory at 1500 MB')
    process.exit(1)
  })
  await new Promise((done) => worker.on('exit', done))
  clearTimeout(wait)
}
