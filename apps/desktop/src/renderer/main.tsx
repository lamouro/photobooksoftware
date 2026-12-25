import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { AiBridge } from '../shared/ai.ts'
import type { BooksBridge } from '../shared/books.ts'
import type { Bridge } from '../shared/bridge.ts'
import type { HomeBridge } from '../shared/home.ts'
import type { PhotosBridge } from '../shared/photos.ts'
import type { SettingsBridge } from '../shared/settings.ts'
import { HomeWindow } from './HomeWindow.tsx'
import { BookWindow } from './book/BookWindow.tsx'
import { loadSettings } from './settings.ts'
import './tokens.css'
import './base.css'

declare global {
  interface Window {
    ai: AiBridge
    photobook: Bridge
    books: BooksBridge
    home: HomeBridge
    photos: PhotosBridge
    settings: SettingsBridge
  }
}

const [version, opened] = await Promise.all([
  window.photobook.version(),
  window.books.current(),
  loadSettings(),
])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {opened ? <BookWindow opened={opened} /> : <HomeWindow version={version} />}
  </StrictMode>,
)
