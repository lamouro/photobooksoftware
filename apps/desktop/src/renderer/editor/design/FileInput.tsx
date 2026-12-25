import type { RefObject } from 'react'

type Props = { input: RefObject<HTMLInputElement | null>; onText: (content: string) => void }

export const FileInput = ({ input, onText }: Props) => (
  <input
    ref={input}
    hidden
    type="file"
    accept=".json"
    onChange={async ({ target }) => {
      const content = await target.files?.[0]?.text()
      target.value = ''
      if (content !== undefined) onText(content)
    }}
  />
)
