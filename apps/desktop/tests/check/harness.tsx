import { createEditor, type Editor, type Id, orderChecklist, type Order } from '@photobook/core'
import { acceptWarning } from '@photobook/render/check'
import { StrictMode, useEffect, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import '../../src/renderer/tokens.css'
import '../../src/renderer/base.css'
import { CheckPanel } from '../../src/renderer/check/CheckPanel.tsx'
import { useCheck } from '../../src/renderer/check/useCheck.ts'
import { ExportWindow } from '../../src/renderer/export/ExportWindow.tsx'
import { PrintAtHome } from '../../src/renderer/export/PrintAtHome.tsx'
import { SendToPrinter } from '../../src/renderer/export/SendToPrinter.tsx'
import { Preview } from '../../src/renderer/preview/Preview.tsx'
import type { BooksBridge } from '../../src/shared/books.ts'
import type { Harness, Shown } from './shown.ts'

declare global {
  interface Window {
    books: BooksBridge
  }
}

const root = createRoot(document.getElementById('root')!)
const events: string[] = []
let editor: Editor
let sessionId: Id
const current = { show: (_shown: Shown) => {} }

function Screens({ first }: { first: Shown }) {
  const [shown, setShown] = useState(first)
  useEffect(() => {
    current.show = setShown
  }, [])
  const { book } = useSyncExternalStore(editor.subscribe, () => editor.state().history)
  const checked = useCheck(book, sessionId, true)
  const check = shown.check ?? checked
  const close = () => setShown({ name: 'none' })
  const common = { book, sessionId, onClose: close }
  const beforeExport = () => (shown.saves === false ? Promise.resolve(false) : editor.flush())
  switch (shown.name) {
    case 'check':
      return (
        <div className="harness">
          <CheckPanel
            {...check}
            onShow={({ pageId, objectId }) => events.push(`show ${pageId} ${objectId}`)}
            onFix={({ commands }) => editor.edit(commands)}
            onAccept={(warning) => editor.edit([acceptWarning(book, warning)])}
            onHelp={(help) => events.push(help)}
            onClose={close}
          />
        </div>
      )
    case 'export':
      return (
        <ExportWindow
          {...common}
          check={check}
          beforeExport={beforeExport}
          onShowCheck={() => setShown({ name: 'check' })}
          onFindPhotos={() => events.push('findPhotos')}
          onNext={(files) => setShown({ name: 'printer', files })}
        />
      )
    case 'printer':
      return (
        <SendToPrinter
          {...common}
          files={shown.files ?? []}
          onOrders={(orders: Order[]) => editor.edit([{ type: 'changeBook', values: { orders } }])}
          onExport={() => setShown({ name: 'export' })}
        />
      )
    case 'home':
      return <PrintAtHome {...common} beforeExport={beforeExport} />
    case 'preview':
      return <Preview {...common} startPageId={shown.startPageId ?? null} />
    default:
      return <p>Closed</p>
  }
}

const screens: Harness = {
  open: async (first: Shown) => {
    const reply = await window.books.choose()
    if (!reply?.opened) throw new Error('The book did not open')
    sessionId = reply.sessionId
    editor = createEditor(reply.book, (change) => window.books.save(reply.sessionId, change))
    root.render(
      <StrictMode>
        <Screens key={sessionId} first={first} />
      </StrictMode>,
    )
    return sessionId
  },
  show: (shown: Shown) => current.show(shown),
  book: () => editor.state().history.book,
  checklist: () => orderChecklist(editor.state().history.book),
  events: () => events,
}

Object.assign(globalThis, { screens })
