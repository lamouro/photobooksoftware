import { useEffect, useMemo, useState } from 'react'
import type { PhoneState } from '../../shared/phone.ts'
import { useBook } from '../book/BookContext.ts'
import { text } from '../text.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Select } from '../ui/Select.tsx'
import { drawCode } from './code.ts'
import './phone.css'
import { words } from './words.ts'

function Code({ link }: { link: string }) {
  const { size, path } = useMemo(() => drawCode(link), [link])
  return (
    <div className="phone-code">
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={words.code}>
        <path d={path} shapeRendering="crispEdges" />
      </svg>
      <span>{link}</span>
    </div>
  )
}

const Lines = ({ lines }: { lines: string[] }) => (
  <ul className="phone-list">
    {lines.map((line) => (
      <li key={line}>{line}</li>
    ))}
  </ul>
)

function Receiving({ state }: { state: PhoneState }) {
  const { link, problem, networks, address, isConnected, copied, refused } = state
  const isEmpty = !isConnected && !copied && !refused
  return (
    <>
      {problem && <Banner kind="warn" message={words.problems[problem]} />}
      <div className="phone">
        {link && <Code link={link} />}
        <div className="phone-side">
          {link && (
            <ol>
              {words.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
          {!problem && (
            <Banner
              kind={isEmpty ? 'info' : 'good'}
              message={
                link ? (isEmpty ? words.waiting : words.connected(copied, refused)) : words.opening
              }
            />
          )}
          {link && <p>{words.oneUse}</p>}
          {networks.length > 1 && address && (
            <Select
              label={words.network}
              value={address}
              options={networks.map((each) => [
                each.address,
                words.networkName(each.name, each.address),
              ])}
              onChange={(chosen) => void window.phone.renew(chosen)}
            />
          )}
        </div>
      </div>
      <details className="phone-help">
        <summary>{words.help}</summary>
        <Lines lines={words.helpLines} />
      </details>
    </>
  )
}

export function PhoneDialog({ onClose }: { onClose: () => void }) {
  const { importer, sessionId } = useBook()
  const [isStarted, setStarted] = useState(false)
  const [state, setState] = useState<PhoneState | null>(null)
  useEffect(() => window.phone.onChange(setState), [])

  function start(): void {
    setStarted(true)
    void importer.run(() => window.phone.receive(sessionId))
  }

  function close(): void {
    void window.phone.close()
    onClose()
  }

  return (
    <Dialog
      key={isStarted ? 'code' : 'about'}
      title={words.add}
      message={words.about}
      onClose={close}
      wide={isStarted}
      actions={
        isStarted ? (
          <>
            <Button onClick={() => void window.phone.renew(state?.address ?? null)}>
              {words.newCode}
            </Button>
            <Button kind="primary" onClick={close}>
              {text.close}
            </Button>
          </>
        ) : (
          <>
            <Button onClick={close}>{text.cancel}</Button>
            <Button kind="primary" onClick={start}>
              {words.showCode}
            </Button>
          </>
        )
      }
    >
      {isStarted ? state && <Receiving state={state} /> : <Lines lines={words.before} />}
    </Dialog>
  )
}
