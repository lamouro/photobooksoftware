import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proofSteps } from '@photobook/render'
import sharp from 'sharp'

export async function proofTable(profile: Uint8Array): Promise<Uint8Array> {
  const steps = Array.from({ length: proofSteps }, (_, step) =>
    Math.round((step * 255) / (proofSteps - 1)),
  )
  const colors = steps.flatMap((r) => steps.flatMap((g) => steps.flatMap((b) => [r, g, b])))
  const raw = { width: colors.length / 3, height: 1, channels: 3 } as const
  const folder = mkdtempSync(join(tmpdir(), 'print-colors-'))
  try {
    const path = join(folder, 'profile.icc')
    writeFileSync(path, profile)
    const inks = await sharp(Uint8Array.from(colors), { raw })
      .withIccProfile(path)
      .tiff({ compression: 'none' })
      .toBuffer()
    return await sharp(inks).toColourspace('srgb').raw().toBuffer()
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 10 })
  }
}
