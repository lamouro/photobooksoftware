import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { Bridge } from '../shared/bridge.ts'
import { Home } from './Home.tsx'
import './tokens.css'
import './base.css'

declare global {
  interface Window {
    photobook: Bridge
  }
}

const version = await window.photobook.version()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Home version={version} />
  </StrictMode>,
)
