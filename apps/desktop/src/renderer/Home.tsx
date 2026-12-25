import './Home.css'
import { text } from './text.ts'
import { Button } from './ui/Button.tsx'
import { EmptyState } from './ui/EmptyState.tsx'

export function Home({ version }: { version: string }) {
  return (
    <>
      <header className="home-actions">
        <Button disabled>{text.newBook}</Button>
        <Button disabled>{text.openBook}</Button>
      </header>
      <main className="home-main">
        <EmptyState title={text.makeFirstBook} message={text.early}>
          <Button disabled>{text.trySample}</Button>
          <Button kind="primary" disabled>
            {text.newBook}
          </Button>
        </EmptyState>
      </main>
      <footer className="home-footer">{text.version(version)}</footer>
    </>
  )
}
