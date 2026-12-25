import {
  type Book,
  type Color,
  type Crop,
  cropOn,
  flipCrop,
  hasFaceAtFold,
  foldBand,
  type Look,
  type PhotoFrame,
  plainCrop,
  densityLimits,
  printQuality,
  type Spread,
  straightenCrop,
  turnCrop,
  zoomCrop,
} from '@photobook/core'
import {
  Check,
  CircleAlert,
  CircleCheck,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
  TriangleAlert,
} from 'lucide-react'
import type { Cropping } from './Canvas.tsx'
import { ColorField } from './ColorField.tsx'
import { Enhance } from './Enhance.tsx'
import type { PhotoAddress } from './pictures.ts'
import { Section } from './Section.tsx'
import { text } from './text.ts'
import { Button } from '../ui/Button.tsx'
import { IconButton } from '../ui/IconButton.tsx'
import { Select } from '../ui/Select.tsx'
import { Slider } from '../ui/Slider.tsx'
import { Switch } from '../ui/Switch.tsx'

type FrameValues = Partial<Omit<PhotoFrame, 'id' | 'kind'>>
type Props = {
  book: Book
  spread: Spread
  frames: PhotoFrame[]
  cropping: Cropping | null
  address: PhotoAddress
  onChange: (
    values: (frame: PhotoFrame) => FrameValues,
    name: 'frame' | 'look' | 'crop',
    slide?: string,
  ) => void
  onCrop: (cropping: Cropping | null) => void
  onAcceptCrop: () => void
  onFill: (area: 'page' | 'spread') => void
  onMove: () => void
}

const icons = { good: CircleCheck, fair: TriangleAlert, poor: CircleAlert }
const black: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 100 }
const white: Color = { space: 'cmyk', c: 0, m: 0, y: 0, k: 0 }
const percent = (value: number) => `${Math.round(value * 100)}%`
const signed = (value: number) => `${value > 0 ? '+' : ''}${Math.round(value * 100)}`
const listOf = <T extends string>(names: Record<T, string>) =>
  Object.entries(names) as [T, string][]

export function FramePanel({
  book,
  spread,
  frames,
  cropping,
  address,
  onChange,
  onCrop,
  onAcceptCrop,
  onFill,
  onMove,
}: Props) {
  const [frame] = frames
  if (!frame) return null
  const photoOf = ({ photoId }: PhotoFrame) => (photoId ? book.photos[photoId] : undefined)
  const photo = photoOf(frame)
  const crop = cropping?.id === frame.id ? cropping.crop : frame.crop
  const quality = photo && printQuality(photo, frame, crop, densityLimits(book.spec))
  const QualityIcon = icons[quality?.level ?? 'good']
  const isAcross = frames.length === 1 && foldBand(book, spread, frame) !== null

  function changeCrop(change: (crop: Crop, frame: PhotoFrame) => Crop, slide?: string) {
    if (cropping) onCrop({ id: cropping.id, crop: change(cropping.crop, frame!) })
    else onChange((item) => ({ crop: change(item.crop, item) }), 'crop', slide)
  }
  const cropPhoto =
    (change: (photo: { width: number; height: number }, frame: PhotoFrame, crop: Crop) => Crop) =>
    (current: Crop, item: PhotoFrame) => {
      const own = photoOf(item)
      return own ? change(own, item, current) : current
    }
  const setLook = (values: Partial<Look>, slide?: string) =>
    onChange(({ look }) => ({ look: { ...look, ...values } }), 'look', slide)

  return (
    <>
      {photo && quality && (
        <Section title={text.photo}>
          <p className={`quality quality-${quality.level}`}>
            <QualityIcon aria-hidden className="icon" />
            {text.quality[quality.level](quality.dpi)}
          </p>
          {isAcross && (
            <p className="hint">
              {hasFaceAtFold(book, spread, frame) ? text.faceAtFold : text.binding}
            </p>
          )}
          {cropping ? (
            <>
              <p className="hint">{text.cropHelp}</p>
              <div className="buttons">
                <Button onClick={() => onCrop(null)}>{text.cancel}</Button>
                <Button kind="primary" onClick={onAcceptCrop}>
                  <Check aria-hidden className="icon" /> {text.accept}
                </Button>
              </div>
            </>
          ) : (
            <div className="buttons">
              <Button
                disabled={frames.length > 1}
                onClick={() => onCrop({ id: frame.id, crop: frame.crop })}
              >
                {text.crop}
              </Button>
              <Button onClick={() => onFill('page')}>{text.fillPage}</Button>
              <Button onClick={() => onFill('spread')}>{text.fillSpread}</Button>
            </div>
          )}
          <Slider
            label={text.zoom}
            min={1}
            max={4}
            step={0.01}
            value={crop.zoom}
            show={percent}
            onChange={(zoom) =>
              changeCrop(
                cropPhoto((own, item, current) => zoomCrop(own, item, current, zoom)),
                'zoom',
              )
            }
          />
          <Slider
            label={text.straighten}
            min={-45}
            max={45}
            step={0.1}
            value={crop.angle}
            show={text.degrees}
            onChange={(angle) =>
              changeCrop(
                cropPhoto((own, item, current) => straightenCrop(own, item, current, angle)),
                'angle',
              )
            }
          />
          <div className="buttons">
            <IconButton
              icon={RotateCcw}
              label={text.rotateLeft}
              onClick={() => changeCrop((now) => turnCrop(now, -1))}
            />
            <IconButton
              icon={RotateCw}
              label={text.rotateRight}
              onClick={() => changeCrop((now) => turnCrop(now, 1))}
            />
            <IconButton
              icon={FlipHorizontal2}
              label={text.flipAcross}
              onClick={() => changeCrop((now) => flipCrop(now, 'across'))}
            />
            <IconButton
              icon={FlipVertical2}
              label={text.flipDown}
              onClick={() => changeCrop((now) => flipCrop(now, 'down'))}
            />
            <Button
              kind="quiet"
              onClick={() =>
                changeCrop(({ fit }, item) => {
                  const own = photoOf(item)
                  return { ...(own ? cropOn(book, spread, item.id, own) : plainCrop), fit }
                })
              }
            >
              {text.resetCrop}
            </Button>
          </div>
          <Switch
            label={text.fitWhole}
            checked={crop.fit === 'whole'}
            onChange={(isWhole) =>
              changeCrop((now) => ({ ...now, fit: isWhole ? 'whole' : 'cover' }))
            }
          />
          {crop.fit === 'whole' && (
            <ColorField
              label={text.frameBackground}
              color={frame.background ?? white}
              onChange={(background) => onChange(() => ({ background }), 'frame', 'background')}
            />
          )}
          {!book.wall && (
            <Button kind="quiet" disabled={frames.length > 1} onClick={onMove}>
              {text.movePhoto}
            </Button>
          )}
          <Button
            kind="quiet"
            onClick={() => onChange(() => ({ photoId: null, crop: plainCrop }), 'frame')}
          >
            {text.removePhoto}
          </Button>
        </Section>
      )}
      <Section title={text.frame}>
        <Select
          label={text.shape}
          value={frame.shape}
          options={listOf(text.shapes)}
          onChange={(shape) =>
            onChange(
              ({ cornerRadius }) => ({
                shape,
                ...(shape === 'rounded' && !cornerRadius && { cornerRadius: 10 }),
              }),
              'frame',
            )
          }
        />
        {frame.shape === 'rounded' && (
          <Slider
            label={text.corners}
            min={0}
            max={50}
            step={1}
            value={frame.cornerRadius}
            show={(value) => `${value}%`}
            onChange={(cornerRadius) => onChange(() => ({ cornerRadius }), 'frame', 'corners')}
          />
        )}
        <Slider
          label={text.border}
          min={0}
          max={36}
          step={0.5}
          value={frame.border?.width ?? 0}
          show={text.points}
          onChange={(width) =>
            onChange(
              ({ border }) => ({
                border: width ? { color: black, position: 'inside', ...border, width } : null,
              }),
              'frame',
              'border',
            )
          }
        />
        {frame.border && (
          <>
            <ColorField
              label={text.borderColor}
              color={frame.border.color}
              onChange={(color) =>
                onChange(
                  ({ border }) => ({ border: border && { ...border, color } }),
                  'frame',
                  'border color',
                )
              }
            />
            <Select
              label={text.borderPlace}
              value={frame.border.position}
              options={listOf(text.borderPlaces)}
              onChange={(position) =>
                onChange(({ border }) => ({ border: border && { ...border, position } }), 'frame')
              }
            />
          </>
        )}
        <Select
          label={text.shadow}
          value={frame.shadow?.kind ?? 'off'}
          options={listOf(text.shadows)}
          onChange={(kind) =>
            onChange(
              ({ shadow }) => ({
                shadow: kind === 'off' ? null : { opacity: shadow?.opacity ?? 0.5, kind },
              }),
              'frame',
            )
          }
        />
        {frame.shadow && (
          <Slider
            label={text.opacity}
            min={0.1}
            max={1}
            step={0.01}
            value={frame.shadow.opacity}
            show={percent}
            onChange={(opacity) =>
              onChange(
                ({ shadow }) => ({ shadow: shadow && { ...shadow, opacity } }),
                'frame',
                'opacity',
              )
            }
          />
        )}
      </Section>
      {photo && (
        <Section title={text.look}>
          <Enhance
            photo={photo}
            look={frame.look}
            address={address}
            onChange={(enhance, slide) => setLook({ enhance }, slide)}
          />
          <Select
            label={text.filter}
            value={frame.look.filter}
            options={listOf(text.filters)}
            onChange={(filter) => setLook({ filter })}
          />
          {listOf(text.looks).map(([key, label]) => (
            <Slider
              key={key}
              label={label}
              min={-1}
              max={1}
              step={0.01}
              value={frame.look[key]}
              show={signed}
              onChange={(value) => setLook({ [key]: value }, key)}
            />
          ))}
        </Section>
      )}
    </>
  )
}
