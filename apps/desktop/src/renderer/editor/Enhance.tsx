import { type Look, type Photo, usualEnhance } from '@photobook/core'
import { shownLook } from '@photobook/render'
import { useEffect, useRef } from 'react'
import './Enhance.css'
import { type PhotoAddress, withLook } from './pictures.ts'
import { text } from './text.ts'
import { Button } from '../ui/Button.tsx'
import { Slider } from '../ui/Slider.tsx'

type Props = {
  photo: Photo
  look: Look
  address: PhotoAddress
  onChange: (enhance: number, slide?: string) => void
}
type SideProps = { label: string; address: string; photo: Photo; look: Look }

function Side({ label, address, photo, look }: SideProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let isCurrent = true
    void (async () => {
      const reply = await fetch(address)
      if (!reply.ok) return
      const picture = await withLook(
        await createImageBitmap(await reply.blob()),
        shownLook(look, photo),
      )
      if (!canvas.current || !isCurrent) return
      canvas.current.width = picture.width
      canvas.current.height = picture.height
      canvas.current.getContext('2d')?.drawImage(picture, 0, 0)
    })().catch(() => {})
    return () => {
      isCurrent = false
    }
  }, [address, photo, look])
  return (
    <figure>
      <canvas ref={canvas} role="img" aria-label={label} />
      <figcaption>{label}</figcaption>
    </figure>
  )
}

export function Enhance({ photo, look, address, onChange }: Props) {
  if (!photo.analysis?.tones) return <p className="hint">{text.enhanceLater}</p>
  const shown = { photo, address: address(photo, 'thumbnail') }
  return (
    <>
      <Slider
        label={text.enhance}
        min={0}
        max={1}
        step={0.01}
        value={look.enhance}
        show={(value) => `${Math.round(value * 100)}%`}
        onChange={(enhance) => onChange(enhance, 'enhance')}
      />
      {look.enhance > 0 && (
        <div className="enhance-sides">
          <Side {...shown} label={text.before} look={{ ...look, enhance: 0 }} />
          <Side {...shown} label={text.after} look={look} />
        </div>
      )}
      <div className="buttons">
        <Button onClick={() => onChange(look.enhance ? 0 : usualEnhance)}>
          {look.enhance ? text.stopEnhancing : text.enhancePhoto}
        </Button>
      </div>
    </>
  )
}
