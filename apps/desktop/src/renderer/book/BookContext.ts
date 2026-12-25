import { createContext, useContext } from 'react'
import type { Id } from '@photobook/core'
import type { Google } from '../google/useGoogle.ts'
import type { Importer } from './useImport.ts'
import type { Sources } from './useSources.ts'

export type BookParts = {
  sessionId: Id
  readOnly: boolean
  importer: Importer
  google: Google
  sources: Sources
}

export const BookContext = createContext<BookParts | null>(null)

export function useBook(): BookParts {
  const parts = useContext(BookContext)
  if (!parts) throw new Error('There is no open book here')
  return parts
}
