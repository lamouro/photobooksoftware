import { useSyncExternalStore } from 'react'
import '../settings/Settings.css'
import { Steps } from '../ui/Steps.tsx'
import './help.css'
import { pages } from './pages.ts'
import { Quoted } from '../ui/Quoted.tsx'
import { ShortcutList } from './ShortcutList.tsx'
import { helpText } from './text.ts'

const keysPage = 'keys'
const places = [...pages, { id: keysPage, title: helpText.shortcuts }]

const onMove = (work: () => void) => {
  window.addEventListener('hashchange', work)
  return () => window.removeEventListener('hashchange', work)
}

export function Help() {
  const place = useSyncExternalStore(onMove, () => location.hash.split('/')[1])
  const { id, title } = places.find((each) => each.id === place) ?? places[0]!
  const page = pages.find((each) => each.id === id)
  return (
    <>
      <header className="settings-top">
        <h1>{helpText.title}</h1>
      </header>
      <div className="settings">
        <nav aria-label={helpText.title}>
          {places.map((each) => (
            <button
              key={each.id}
              type="button"
              aria-current={each.id === id ? 'page' : undefined}
              onClick={() => {
                location.hash = `help/${each.id}`
              }}
            >
              {each.title}
            </button>
          ))}
        </nav>
        <main key={id} tabIndex={0} className="help-page">
          <h2>{title}</h2>
          {!page && <ShortcutList />}
          {page && (
            <>
              <p>
                <Quoted>{page.about}</Quoted>
              </p>
              {page.steps && (
                <ol className="help-steps">
                  {page.steps.map((step) => (
                    <li key={step}>
                      <Quoted>{step}</Quoted>
                    </li>
                  ))}
                </ol>
              )}
              {page.pictured && <Steps steps={page.pictured} />}
              {page.notes?.map((note) => (
                <p key={note}>
                  <Quoted>{note}</Quoted>
                </p>
              ))}
            </>
          )}
        </main>
      </div>
    </>
  )
}
