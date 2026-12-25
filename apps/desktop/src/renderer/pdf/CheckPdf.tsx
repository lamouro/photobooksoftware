import { type Editor, fillPages, type Id } from '@photobook/core'
import type { PdfFinding, PdfPart } from '@photobook/export'
import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { PageRange } from '../../shared/exports.ts'
import type { CheckedPdf } from '../../shared/pdfs.ts'
import { useBook } from '../book/BookContext.ts'
import { isRange, RangeFields } from '../export/choices.tsx'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Progress } from '../ui/Progress.tsx'
import { Select } from '../ui/Select.tsx'
import './CheckPdf.css'
import { pdfText as text } from './text.ts'

type State =
  | { kind: 'ready' | 'checking' | 'failed' }
  | { kind: 'checked' | 'notPlaced'; pdf: CheckedPdf }
  | { kind: 'placing'; done: number; total: number }
  | { kind: 'placed'; amount: number }

const mild = new Set<PdfFinding['kind']>(['color', 'transparency', 'extras', 'notMeasured'])
const isMild = (found: PdfFinding) =>
  mild.has(found.kind) || (found.kind === 'resolution' && found.density >= 150)

export function CheckPdf({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const { sessionId, readOnly, importer } = useBook()
  const { book } = useSyncExternalStore(editor.subscribe, editor.state).history
  const [part, setPart] = useState<PdfPart>('pages')
  const [range, setRange] = useState<PageRange | null>(null)
  const [state, setState] = useState<State>({ kind: 'ready' })
  const stop = useRef(new AbortController())
  useEffect(() => () => stop.current.abort(), [])
  const isBusy = state.kind === 'checking' || state.kind === 'placing'

  async function check() {
    const before = state
    setState({ kind: 'checking' })
    try {
      const pdf = await window.pdfs.check(sessionId, part)
      setRange(null)
      setState(pdf ? { kind: 'checked', pdf } : before)
    } catch {
      setState({ kind: 'failed' })
    }
  }

  async function place(pdf: CheckedPdf) {
    stop.current = new AbortController()
    const { signal } = stop.current
    const { from, to } = range ?? { from: 1, to: pdf.report.pages }
    const numbers = Array.from({ length: to - from + 1 }, (_, index) => from + index)
    const total = numbers.length
    const ids: Id[] = []
    setState({ kind: 'placing', done: 0, total })
    try {
      const { drawPages } = await import('./draw.ts')
      const add = async (number: number, picture: Uint8Array) => {
        const [id] = await importer.run(() => window.pdfs.addPage(sessionId, number, picture))
        if (!id) throw new Error('A page was not added')
        ids.push(id)
        setState({ kind: 'placing', done: ids.length, total })
      }
      await drawPages(await window.pdfs.read(sessionId), numbers, add, signal)
      importer.dismiss()
      if (signal.aborted) return setState({ kind: 'checked', pdf })
      const { commands } = fillPages(editor.state().history.book, ids)
      const isPlaced = editor.edit(commands, { name: text.step })
      return setState(isPlaced ? { kind: 'placed', amount: total } : { kind: 'notPlaced', pdf })
    } catch {
      importer.dismiss()
      return setState({ kind: signal.aborted ? 'checked' : 'notPlaced', pdf })
    }
  }

  const pdf = state.kind === 'checked' || state.kind === 'notPlaced' ? state.pdf : null
  const report = pdf?.report
  const mayPlace = Boolean(report?.pages) && !readOnly
  return (
    <Dialog
      wide
      title={text.title}
      message={text.about}
      onClose={isBusy ? () => stop.current.abort() : onClose}
      actions={
        <>
          <Button
            disabled={state.kind === 'checking'}
            onClick={state.kind === 'placing' ? () => stop.current.abort() : onClose}
          >
            {state.kind === 'placing' ? text.cancel : text.close}
          </Button>
          {!isBusy && (
            <Button kind={pdf ? 'plain' : 'primary'} onClick={() => void check()}>
              {pdf || state.kind === 'placed' ? text.other : text.choose}
            </Button>
          )}
          {pdf && mayPlace && (
            <Button
              kind="primary"
              disabled={!isRange(range, pdf.report.pages)}
              onClick={() => void place(pdf)}
            >
              {text.place}
            </Button>
          )}
        </>
      }
    >
      {!isBusy && (
        <Select
          label={text.part}
          value={part}
          options={Object.entries(text.parts) as [PdfPart, string][]}
          onChange={(next) => {
            setPart(next)
            setState({ kind: 'ready' })
          }}
        />
      )}
      {state.kind === 'checking' && <Progress label={text.checking} done={0} total={0} />}
      {state.kind === 'placing' && (
        <>
          <p role="status">{text.placing(state.done, state.total)}</p>
          <Progress label={text.step} done={state.done} total={state.total} />
        </>
      )}
      {state.kind === 'failed' && <Banner kind="bad" message={text.failed} />}
      {state.kind === 'notPlaced' && <Banner kind="bad" message={text.notPlaced} />}
      {state.kind === 'placed' && <Banner kind="good" message={text.placed(state.amount)} />}
      {pdf && report && (
        <section className="pdf-report" aria-label={pdf.name}>
          <h3>{pdf.name}</h3>
          <p role="status" className="pdf-summary">
            {!report.findings.length && <CircleCheck aria-hidden className="icon pdf-good" />}
            {report.findings.length
              ? text.found(report.findings.length)
              : text.clean(book.spec.profile)}
          </p>
          <ul>
            {report.findings.map((found, index) => {
              const Icon = isMild(found) ? TriangleAlert : CircleAlert
              return (
                <li key={`${index} ${found.kind}`}>
                  <Icon aria-hidden className={`icon ${isMild(found) ? 'pdf-warn' : 'pdf-bad'}`} />
                  {text.finding(found)}
                </li>
              )
            })}
          </ul>
          {report.pages > 0 && (
            <dl>
              {text.facts(report).map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {mayPlace && (
            <>
              <p className="export-note">{text.placeHelp}</p>
              <RangeFields range={range} pages={report.pages} onChange={setRange} />
            </>
          )}
        </section>
      )}
    </Dialog>
  )
}
