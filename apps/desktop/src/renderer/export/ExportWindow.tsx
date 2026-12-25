import { type Book, type Id, isCoverReady } from '@photobook/core'
import { useEffect, useState } from 'react'
import type { ExportChoices } from '../../shared/exports.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Field } from '../ui/Field.tsx'
import { Select } from '../ui/Select.tsx'
import { Slider } from '../ui/Slider.tsx'
import { Switch } from '../ui/Switch.tsx'
import type { CheckState } from '../check/useCheck.ts'
import { Choices, isRange, RangeFields } from './choices.tsx'
import './ExportWindow.css'
import { exportText as text, pagesOf } from './text.ts'
import { useRun } from './useRun.ts'
import { Working } from './Working.tsx'

type Kind = ExportChoices['kind']
type Props = {
  book: Book
  sessionId: Id
  check: CheckState
  first?: Kind
  beforeExport: () => Promise<boolean>
  onShowCheck: () => void
  onFindPhotos?: (() => void) | undefined
  onNext: (files: string[]) => void
  onClose: () => void
}

type Options = Omit<Extract<ExportChoices, { kind: 'pictures' }>, 'kind'> & {
  watermark: string
  embedPhotos: boolean
  wallFormat: Extract<ExportChoices, { kind: 'wall' }>['format']
}

const mostNames = 6
const usual: Options = {
  range: null,
  spreads: false,
  format: 'jpg',
  density: 150,
  watermark: '',
  embedPhotos: false,
  wallFormat: 'pdf',
}

function choicesFor(kind: Kind, options: Options, cover: boolean): ExportChoices {
  const { range, spreads, format, density, watermark, embedPhotos } = options
  switch (kind) {
    case 'print':
      return { kind, cover }
    case 'illustrator':
      return { kind, range, embedPhotos }
    case 'share':
      return { kind, range, spreads, watermark: watermark.trim() }
    case 'ebook':
      return { kind, range }
    case 'pictures':
      return { kind, range, spreads, format, density }
    case 'wall':
      return { kind, format: options.wallFormat }
    default:
      return { kind }
  }
}

export function ExportWindow(props: Props) {
  const {
    book,
    sessionId,
    check,
    first = book.wall ? 'wall' : 'print',
    beforeExport,
    onShowCheck,
    onFindPhotos,
    onNext,
    onClose,
  } = props
  const [kind, setKind] = useState<Kind>(first)
  const [options, setOptions] = useState(usual)
  const [folder, setFolder] = useState('')
  const pages = book.pages.length
  const { wall, print, illustrator, ebook, ...always } = text.choices
  const offered: Partial<typeof text.choices> = book.wall
    ? { wall, ...always }
    : { print, illustrator, ebook, ...always }
  const blocks = (what: 'print' | 'cover') =>
    (check.warnings ?? []).filter(({ blocks: found }) => found === what).length
  const problems = blocks('print')
  const missing = (check.warnings ?? []).filter(({ help }) => help === 'findPhotos').length
  const others = problems - missing
  const hasCover = isCoverReady(book) && blocks('cover') === 0
  const choices = choicesFor(kind, options, hasCover)
  const { run, closing, start, reset } = useRun(beforeExport, () =>
    window.exporting.start(sessionId, choices),
  )
  const set = (values: Partial<Options>) => setOptions((last) => ({ ...last, ...values }))
  const isPrint = kind === 'print'
  const isChecked = isPrint || kind === 'wall'
  const isChecking = isChecked && !check.failed && (check.busy || !check.warnings)
  const hasRange = ['illustrator', 'share', 'pictures', 'ebook'].includes(kind)
  const wantsCover =
    (isPrint && !problems && !isChecking) || (kind === 'illustrator' && !options.range)
  const isBad = hasRange && !isRange(options.range, pages)

  useEffect(() => {
    let isGone = false
    void window.exporting.folder(sessionId).then((path) => {
      if (!isGone) setFolder(path)
    })
    return () => {
      isGone = true
    }
  }, [sessionId])

  const again = (
    <>
      <Button onClick={onClose}>{text.close}</Button>
      <Button onClick={reset}>{text.back}</Button>
    </>
  )

  if (run.kind === 'running') {
    return <Working title={text.working} sessionId={sessionId} progress={run} closing={closing} />
  }
  if (run.kind === 'done') {
    const { names, coverLeftOut, lostPhotos } = run
    const left = names.length - mostNames
    return (
      <Dialog
        title={coverLeftOut ? text.pagesReady : text.done[kind]}
        onClose={onClose}
        actions={
          <>
            <Button onClick={onClose}>{text.close}</Button>
            <Button
              kind={isPrint ? 'plain' : 'primary'}
              onClick={() => void window.exporting.showFiles(sessionId)}
            >
              {text.showFiles}
            </Button>
            {isPrint && (
              <Button kind="primary" onClick={() => onNext(names)}>
                {text.next}
              </Button>
            )}
          </>
        }
      >
        {coverLeftOut && <Banner kind="warn" message={text.coverLeftOut} />}
        {lostPhotos.length > 0 && (
          <Banner kind="warn" message={text.lostPhotos(lostPhotos.length)} />
        )}
        <ul className="export-files" aria-label={text.files}>
          {names.slice(0, mostNames).map((name) => (
            <li key={name}>{name}</li>
          ))}
          {left > 0 && <li>{text.moreFiles(left)}</li>}
        </ul>
        <p className="export-note export-path">{run.folder}</p>
      </Dialog>
    )
  }
  if (run.kind !== 'choosing') {
    const isCancelled = run.kind === 'cancelled'
    const message = run.kind === 'failed' ? text.failure(run, book) : text.notSaved
    return (
      <Dialog
        title={text.title}
        onClose={onClose}
        actions={
          <>
            {again}
            {!isCancelled && (
              <Button kind="primary" onClick={start}>
                {text.again}
              </Button>
            )}
          </>
        }
      >
        <Banner
          kind={isCancelled ? 'info' : 'bad'}
          message={isCancelled ? text.cancelled : message}
        />
      </Dialog>
    )
  }

  return (
    <Dialog
      wide
      title={text.title}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{text.cancel}</Button>
          <Button
            kind="primary"
            disabled={isChecking || isBad || (isChecked && problems > 0)}
            onClick={start}
          >
            {text.start}
          </Button>
        </>
      }
    >
      <Choices legend={text.what} value={kind} options={offered} onChange={setKind} />
      {isChecked && check.failed && <Banner kind="warn" message={text.checkFailed} />}
      {isChecked && missing > 0 && (
        <Banner kind="bad" message={text.missing(missing)}>
          {onFindPhotos && <Button onClick={onFindPhotos}>{text.findPhotos}</Button>}
          <Button onClick={onShowCheck}>{text.showPages}</Button>
        </Banner>
      )}
      {isChecked && others > 0 && (
        <Banner kind="bad" message={text.blocked(others)}>
          <Button onClick={onShowCheck}>{text.showCheck}</Button>
        </Banner>
      )}
      {wantsCover && !(isPrint ? hasCover : isCoverReady(book)) && (
        <Banner kind="warn" message={text.noCover}>
          <Button onClick={onShowCheck}>{text.showCheck}</Button>
        </Banner>
      )}
      <p role="status">
        {isChecking
          ? text.checking
          : text.summary(choices, hasRange && !isBad ? pagesOf(options.range, pages) : pages)}
      </p>
      <details className="export-more">
        <summary>{text.more}</summary>
        <div className="export-options">
          {hasRange && (
            <RangeFields range={options.range} pages={pages} onChange={(range) => set({ range })} />
          )}
          {kind === 'illustrator' && (
            <Switch
              label={text.embed}
              help={text.embedHelp}
              checked={options.embedPhotos}
              onChange={(embedPhotos) => set({ embedPhotos })}
            />
          )}
          {(kind === 'share' || kind === 'pictures') && (
            <Select
              label={text.shape}
              value={options.spreads ? 'spreads' : 'single'}
              options={[
                ['single', text.single],
                ['spreads', text.spreads],
              ]}
              onChange={(value) => set({ spreads: value === 'spreads' })}
            />
          )}
          {kind === 'share' && (
            <Field
              label={text.watermark}
              help={text.watermarkHelp}
              maxLength={200}
              value={options.watermark}
              onChange={(event) => set({ watermark: event.target.value })}
            />
          )}
          {kind === 'wall' && (
            <Select
              label={text.format}
              value={options.wallFormat}
              options={[
                ['pdf', 'PDF'],
                ['tiff', 'TIFF'],
                ['jpg', 'JPG'],
              ]}
              onChange={(wallFormat) => set({ wallFormat })}
            />
          )}
          {kind === 'pictures' && (
            <>
              <Select
                label={text.format}
                value={options.format}
                options={[
                  ['jpg', 'JPG'],
                  ['png', 'PNG'],
                ]}
                onChange={(format) => set({ format })}
              />
              <Slider
                label={text.density}
                min={72}
                max={300}
                step={1}
                value={options.density}
                show={text.dpi}
                onChange={(density) => set({ density })}
              />
            </>
          )}
          <div className="export-folder">
            <p>
              <strong>{text.folder}</strong>
              <span className="export-path">{folder}</span>
            </p>
            <Button onClick={() => void window.exporting.chooseFolder(sessionId).then(setFolder)}>
              {text.change}
            </Button>
          </div>
        </div>
      </details>
    </Dialog>
  )
}
