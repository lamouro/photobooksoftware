import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HomeWindow } from './HomeWindow.tsx'
import { BookWindow } from './book/BookWindow.tsx'
import { Help } from './help/Help.tsx'
import { loadSettings } from './settings.ts'
import './tokens.css'
import './base.css'

const [version, opened] = await Promise.all([
  window.photobook.version(),
  window.books.current(),
  loadSettings(),
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {location.hash.startsWith('#help') ? (
      <Help />
    ) : opened ? (
      <BookWindow opened={opened} />
    ) : (
      <HomeWindow version={version} />
    )}
  </StrictMode>,
)
